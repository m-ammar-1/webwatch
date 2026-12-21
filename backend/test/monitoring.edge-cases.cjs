const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });
const pg = require('pg');

const { NestFactory } = require('@nestjs/core');
const { SchedulerRegistry } = require('@nestjs/schedule');
const { ConflictException } = require('@nestjs/common');
const { AppModule } = require('../dist/app.module');
const { UsersService } = require('../dist/users/users.service');
const { TargetsService } = require('../dist/targets/targets.service');
const { MonitoringService } = require('../dist/monitoring/monitoring.service');
const { ChecksService } = require('../dist/checks/checks.service');
const { IncidentsService } = require('../dist/incidents/incidents.service');
const { SsrfService } = require('../dist/monitoring/ssrf.service');

const TEST_EMAIL = 'test.monitoring.edge@webwatch.dev';

async function runDbQuery(sql, params = []) {
  const client = new pg.Client({
    host: process.env.DB_HOST || '127.0.0.1',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'webwatch',
  });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

/**
 * Starts a local HTTP test server over real TCP sockets so Axios, httpAgent,
 * pinnedLookup, proxy:false, maxRedirects:0, stream destruction, and AbortController
 * are exercised end-to-end without mocking axios.request.
 */
function startLocalTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/ok' || req.url.startsWith('/ok?')) {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
        return;
      }

      if (req.url === '/fail-500') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Error');
        return;
      }

      // Rejects HEAD with 405; returns 200 on GET with >2 MB declared Content-Length
      if (req.url === '/head-405-large') {
        if (req.method === 'HEAD') {
          res.writeHead(405, { 'Content-Type': 'text/plain' });
          res.end();
          return;
        }
        const chunk = Buffer.alloc(64 * 1024, 'a');
        res.writeHead(200, {
          'Content-Type': 'text/plain',
          'Content-Length': String(2.5 * 1024 * 1024),
        });
        res.write(chunk);
        // Client destroys stream immediately; end gracefully if still open
        setTimeout(() => {
          if (!res.writableEnded) res.end();
        }, 500);
        return;
      }

      // Redirects to internal localhost:3000 -> must be blocked by SSRF hop-2 check
      if (req.url === '/redirect-to-localhost') {
        res.writeHead(302, { Location: 'http://127.0.0.1:3000/health' });
        res.end();
        return;
      }

      // Infinite redirect loop -> must fail after MAX_REDIRECTS (5)
      if (req.url === '/redirect-loop') {
        res.writeHead(302, { Location: '/redirect-loop' });
        res.end();
        return;
      }

      // Slow tarpit endpoint for hard wall-clock deadline & concurrency tests
      if (req.url === '/slow' || req.url.startsWith('/slow?')) {
        const timer = setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'text/plain' });
            res.end('Finally done');
          }
        }, 3000);
        req.on('close', () => clearTimeout(timer));
        return;
      }

      res.writeHead(404);
      res.end('Not Found');
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function main() {
  await runDbQuery('DELETE FROM users WHERE email = $1', [TEST_EMAIL]);

  const { server: testHttpServer, baseUrl } = await startLocalTestServer();
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  const schedulerRegistry = app.get(SchedulerRegistry);
  const usersService = app.get(UsersService);
  const targetsService = app.get(TargetsService);
  const monitoringService = app.get(MonitoringService);
  const checksService = app.get(ChecksService);
  const incidentsService = app.get(IncidentsService);
  const ssrfService = app.get(SsrfService);

  // Allow ONLY our ephemeral testHttpServer URL to pass hop-1 SSRF check;
  // every other URL (including redirect destinations like 127.0.0.1:3000) goes
  // through the REAL unmodified SsrfService.validateAndResolve!
  const realValidateAndResolve = ssrfService.validateAndResolve.bind(ssrfService);
  ssrfService.validateAndResolve = async (rawUrl) => {
    if (typeof rawUrl === 'string' && rawUrl.startsWith(baseUrl)) {
      const parsedUrl = new URL(rawUrl);
      return {
        normalizedUrl: parsedUrl.href,
        parsedUrl,
        resolvedAddress: '127.0.0.1',
        family: 4,
      };
    }
    return realValidateAndResolve(rawUrl);
  };

  try {
    // 1. Verify NestJS SchedulerRegistry registered the active 1-minute cron
    const cronJobs = schedulerRegistry.getCronJobs();
    assert.equal(cronJobs.size, 1, 'Expected exactly 1 registered cron job');
    const [cronJob] = Array.from(cronJobs.values());
    assert.equal(cronJob.cronTime.source, '0 * * * * *');
    assert.equal(cronJob.isActive, true);
    console.log('PASS EDGE-1: 1-minute Cron (0 * * * * *) verified active in SchedulerRegistry');

    // 2. Verify proxy:false ignores HTTP_PROXY environment variable
    const prevProxy = process.env.HTTP_PROXY;
    process.env.HTTP_PROXY = 'http://127.0.0.1:1';
    try {
      const proxyRes = await monitoringService.performSafeHttpCheck(`${baseUrl}/ok`);
      assert.equal(proxyRes.status, 'UP');
      assert.equal(proxyRes.httpStatusCode, 200);
    } finally {
      if (prevProxy === undefined) delete process.env.HTTP_PROXY;
      else process.env.HTTP_PROXY = prevProxy;
    }
    console.log('PASS EDGE-2: proxy:false ignores HTTP_PROXY env var over real TCP socket');

    // 3. Verify HEAD -> GET fallback on 405 AND large >2 MB Content-Length succeeds
    const fallbackRes = await monitoringService.performSafeHttpCheck(
      `${baseUrl}/head-405-large`,
    );
    assert.equal(fallbackRes.status, 'UP');
    assert.equal(fallbackRes.httpStatusCode, 200);
    console.log('PASS EDGE-3: HEAD 405 -> GET fallback succeeded on >2.5MB response without false failure');

    // 4. Verify real TCP 302 redirect to http://127.0.0.1:3000/health is blocked by SSRF hop-2 validation
    const redirectSsrf = await monitoringService.performSafeHttpCheck(
      `${baseUrl}/redirect-to-localhost`,
    );
    assert.equal(redirectSsrf.status, 'DOWN');
    assert.ok(
      redirectSsrf.errorMessage && redirectSsrf.errorMessage.includes('Blocked:'),
      `Expected SSRF block on redirect hop, got: ${redirectSsrf.errorMessage}`,
    );
    console.log('PASS EDGE-4: Real TCP 302 redirect to 127.0.0.1:3000 blocked by SsrfService');

    // 5. Verify >5 redirect loop terminates safely as DOWN
    const loopRes = await monitoringService.performSafeHttpCheck(
      `${baseUrl}/redirect-loop`,
    );
    assert.equal(loopRes.status, 'DOWN');
    assert.ok(loopRes.errorMessage.includes('Too many redirects'));
    console.log('PASS EDGE-5: Redirect loop (>5 hops) rejected cleanly as DOWN');

    // 6. Verify hard AbortController wall-clock deadline aborts slow tarpit endpoint
    const t0 = Date.now();
    const timeoutRes = await monitoringService.performSafeHttpCheck(
      `${baseUrl}/slow`,
      700,
    );
    const elapsed = Date.now() - t0;
    assert.equal(timeoutRes.status, 'DOWN');
    assert.equal(timeoutRes.errorMessage, 'Request timed out after 10 seconds');
    assert.ok(elapsed < 2000, `Expected hard abort near 700ms, took ${elapsed}ms`);
    console.log(`PASS EDGE-6: Hard wall-clock deadline aborted slow request cleanly in ${elapsed}ms`);

    // Create test user + targets in real PostgreSQL
    const user = await usersService.create({
      name: 'Edge Case User',
      email: TEST_EMAIL,
      passwordHash: '$2b$10$dummyhashfortestingonlyxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    });

    const slowTarget = await targetsService.create(user.id, {
      name: 'Slow Target',
      url: `${baseUrl}/slow`,
      isActive: false,
    });

    // 7. Verify concurrent manual check lock returns 409 Conflict
    const firstManualPromise = monitoringService.checkTargetNow(slowTarget.id, user.id);
    await new Promise((r) => setTimeout(r, 80));
    let gotConflict = false;
    try {
      await monitoringService.checkTargetNow(slowTarget.id, user.id);
    } catch (err) {
      if (err instanceof ConflictException) gotConflict = true;
    }
    assert.equal(gotConflict, true, 'Concurrent manual check must throw 409 ConflictException');
    await firstManualPromise;
    console.log('PASS EDGE-7: Concurrent manual check rejected with 409 Conflict');

    // 8. Verify mid-check target deletion handles PostgreSQL FK 23503 cleanly
    const deleteTarget = await targetsService.create(user.id, {
      name: 'Deleted Mid Check',
      url: `${baseUrl}/slow?deleteTest=1`,
      isActive: false,
    });
    const inFlight = monitoringService.executeCheckForTarget(deleteTarget);
    await new Promise((r) => setTimeout(r, 150));
    await targetsService.remove(deleteTarget.id, user.id);
    const midDelResult = await inFlight;
    assert.equal(midDelResult.deletedMidCheck, true);
    console.log('PASS EDGE-8: Mid-check target deletion handled gracefully without 500 crash');

    // 9. Verify scheduler failure isolation (1 healthy + 1 failing + 1 paused) & overlap skip
    const okTarget = await targetsService.create(user.id, {
      name: 'Healthy Target',
      url: `${baseUrl}/ok`,
      isActive: true,
    });
    const failTarget = await targetsService.create(user.id, {
      name: 'Failing Target',
      url: `${baseUrl}/fail-500`,
      isActive: true,
    });
    const pausedTarget = await targetsService.create(user.id, {
      name: 'Paused Target',
      url: `${baseUrl}/head-405-large`,
      isActive: false,
    });

    const [schedRun, overlapRun] = await Promise.all([
      monitoringService.runScheduledMonitoring(),
      monitoringService.runScheduledMonitoring(),
    ]);
    assert.equal(schedRun.skipped, false);
    assert.equal(overlapRun.skipped, true);
    assert.ok(schedRun.upCount >= 1);
    assert.ok(schedRun.downCount >= 1);

    const okChecks = await checksService.getPaginatedHistory(okTarget.id, user.id, {});
    const failChecks = await checksService.getPaginatedHistory(failTarget.id, user.id, {});
    const pausedChecks = await checksService.getPaginatedHistory(pausedTarget.id, user.id, {});
    const failIncidents = await incidentsService.findByTarget(failTarget.id, user.id, {});

    assert.equal(okChecks.meta.total, 1);
    assert.equal(okChecks.data[0].status, 'UP');
    assert.equal(failChecks.meta.total, 1);
    assert.equal(failChecks.data[0].status, 'DOWN');
    assert.equal(failIncidents.counts.ongoing, 1);
    assert.equal(pausedChecks.meta.total, 0);
    console.log(
      'PASS EDGE-9: Scheduler isolated failure (1 UP + 1 DOWN/incident), skipped paused target, and blocked overlap',
    );

    // 10. Finding 5.2 regression test: SQL full-period response-time avg/min/max across >200 rows
    const bulkTarget = await targetsService.create(user.id, {
      name: 'Bulk Analytics Target',
      url: `${baseUrl}/ok?bulk=1`,
      isActive: false,
    });

    const now = Date.now();
    const values = [];
    // Oldest 10 checks = 1000ms; newest 200 checks = 100ms -> true avg = (10000 + 20000)/210 = 143ms
    for (let i = 0; i < 210; i++) {
      const rt = i < 10 ? 1000 : 100;
      const checkedAt = new Date(now - (210 - i) * 60 * 1000).toISOString();
      values.push(`('${bulkTarget.id}', 'UP', ${rt}, 200, '${checkedAt}')`);
    }
    await runDbQuery(
      `INSERT INTO monitoring_checks (target_id, status, response_time, http_status_code, checked_at) VALUES ${values.join(',')}`,
    );

    const rtStats = await checksService.getResponseTimesForOwnedTarget(
      bulkTarget.id,
      user.id,
      '24h',
    );
    assert.equal(rtStats.totalChecksInPeriod, 210);
    assert.equal(rtStats.points.length, 200, 'Chart points should still cap at 200');
    assert.equal(rtStats.maxResponseTime, 1000, 'SQL MAX must include rows older than the latest 200');
    assert.equal(rtStats.minResponseTime, 100);
    assert.equal(rtStats.averageResponseTime, 143, 'SQL AVG must compute across all 210 rows');
    console.log(
      'PASS EDGE-10: Full-period SQL response-time stats accurate across 210 rows while chart caps at 200 points',
    );

    console.log('ALL_MONITORING_EDGE_CASE_TESTS_PASSED');
  } finally {
    ssrfService.validateAndResolve = realValidateAndResolve;
    await app.close();
    testHttpServer.close();
    await runDbQuery('DELETE FROM users WHERE email = $1', [TEST_EMAIL]).catch(() => {});
  }
}

main().catch((err) => {
  console.error('MONITORING EDGE-CASE TEST FAILED:', err);
  process.exit(1);
});
