import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { startMockSmtpServer } from './mock-smtp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const USER_A_EMAIL = 'test.phase3.usera@webwatch.dev';
const USER_B_EMAIL = 'test.phase3.userb@webwatch.dev';

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Backend server failed to start in time');
}

function getAuthCookie(res) {
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/webwatch_token=([^;]+)/);
  assert.ok(match, 'Expected webwatch_token HttpOnly cookie');
  return `webwatch_token=${match[1]}`;
}

async function api(route, { method = 'GET', cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json };
}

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

async function registerVerifyAndLogin(smtp, name, email, password) {
  const regRes = await fetch(`${BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password, confirmPassword: password }),
  });
  assert.equal(regRes.status, 201);

  const otpMsg = smtp.getLastMessageFor(email);
  assert.ok(otpMsg?.otp, `Expected OTP email for ${email}`);

  const verifyRes = await fetch(`${BASE_URL}/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, otp: otpMsg.otp }),
  });
  assert.equal(verifyRes.status, 200);

  const loginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(loginRes.status, 200);
  return getAuthCookie(loginRes);
}

async function runIntegrationTests() {
  const smtp = await startMockSmtpServer();
  const server = spawn('node', ['dist/main'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtp.port),
      SMTP_SECURE: 'false',
      SMTP_USER: 'phase3-mock@webwatch.local',
      SMTP_PASSWORD: 'phase3-mock-password',
      SMTP_FROM: 'WebWatch <no-reply@webwatch.local>',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server-err] ${d}`));

  try {
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [
      [USER_A_EMAIL, USER_B_EMAIL],
    ]);
    await waitForServer();

    // 1. Register, verify email OTP, and log in User A and User B
    const cookieA = await registerVerifyAndLogin(
      smtp,
      'User A',
      USER_A_EMAIL,
      'Password123!',
    );
    const cookieB = await registerVerifyAndLogin(
      smtp,
      'User B',
      USER_B_EMAIL,
      'Password123!',
    );
    console.log('PASS P3-1: Registered, OTP-verified & logged in User A & User B');

    // 2. Comprehensive SSRF & IPv6/IPv4 bypass blocking (including all review findings!)
    const blockedUrls = [
      'not-a-valid-url',
      'ftp://example.com',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://user:pass@example.com',
      'http://localhost:3000/health',
      'http://localhost./',
      'http://localhost../',
      'http://sub.localhost/test',
      'http://printer.local',
      'http://metadata.google.internal',
      'http://127.0.0.1:3000',
      'http://2130706433/',
      'http://0x7f000001/',
      'http://0177.0.0.1/',
      'http://127.1/',
      'http://10.0.0.1',
      'http://172.16.0.1',
      'http://192.168.1.1',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1',
      'http://0.0.0.0',
      'http://[::1]:3000',
      'http://[::127.0.0.1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:7f00:1]/',
      'http://[::ffff:0:127.0.0.1]/',
      'http://[64:ff9b::1]/',
      'http://[64:ff9b:1::1]/',
      'http://[2001::1]/',
      'http://[2001:2::1]/',
      'http://[2001:10::1]/',
      'http://[2001:20::1]/',
      'http://[2001:db8::1]/',
      'http://[2002::1]/',
      'http://[fc00::1]',
      'http://[fe80::1]',
    ];

    for (const badUrl of blockedUrls) {
      const res = await api('/targets', {
        method: 'POST',
        cookie: cookieA,
        body: { name: 'Bad Target', url: badUrl },
      });
      assert.equal(
        res.status,
        400,
        `Expected SSRF/invalid URL "${badUrl}" to be rejected with 400, got ${res.status}`,
      );
    }
    console.log(
      `PASS P3-2: All ${blockedUrls.length} invalid & SSRF URLs (including IPv6 bypass variants) blocked (400)`,
    );

    // 3. Target CRUD, 0-check empty state, duplicate URL, toggle, and public slug invariant
    const createA = await api('/targets', {
      method: 'POST',
      cookie: cookieA,
      body: {
        name: 'Example Site',
        url: 'https://example.com',
        description: 'Primary test target',
        isPublic: true,
        publicSlug: 'phase3-example-status',
      },
    });
    assert.equal(createA.status, 201);
    const targetAId = createA.body.id;
    assert.equal(createA.body.currentStatus, 'UNKNOWN');
    assert.equal(createA.body.uptime24h, null);

    // Verify 0-check uptime endpoint handles no history cleanly
    const zeroUptime = await api(`/targets/${targetAId}/uptime?period=24h`, {
      cookie: cookieA,
    });
    assert.equal(zeroUptime.status, 200);
    assert.equal(zeroUptime.body.selected.totalChecks, 0);
    assert.equal(zeroUptime.body.selected.uptimePercentage, null);

    // Finding 2.1 regression test: clearing publicSlug while isPublic=true MUST auto-generate a slug
    const clearSlug = await api(`/targets/${targetAId}`, {
      method: 'PATCH',
      cookie: cookieA,
      body: { publicSlug: null },
    });
    assert.equal(clearSlug.status, 200);
    assert.equal(clearSlug.body.isPublic, true);
    assert.ok(
      typeof clearSlug.body.publicSlug === 'string' &&
        clearSlug.body.publicSlug.length >= 3,
      'Active public target must never have null publicSlug',
    );

    // Restore explicit slug for later public status test
    const restoreSlug = await api(`/targets/${targetAId}`, {
      method: 'PATCH',
      cookie: cookieA,
      body: { publicSlug: 'phase3-example-status' },
    });
    assert.equal(restoreSlug.status, 200);
    assert.equal(restoreSlug.body.publicSlug, 'phase3-example-status');

    // Duplicate URL for same user -> 409
    const dupA = await api('/targets', {
      method: 'POST',
      cookie: cookieA,
      body: { name: 'Dup Example', url: 'https://example.com/' },
    });
    assert.equal(dupA.status, 409);

    // Same URL allowed for User B
    const createB = await api('/targets', {
      method: 'POST',
      cookie: cookieB,
      body: { name: 'User B Example', url: 'https://example.com' },
    });
    assert.equal(createB.status, 201);

    // Toggle active -> false -> true
    const toggleOff = await api(`/targets/${targetAId}/toggle`, {
      method: 'PATCH',
      cookie: cookieA,
    });
    assert.equal(toggleOff.body.isActive, false);
    const toggleOn = await api(`/targets/${targetAId}/toggle`, {
      method: 'PATCH',
      cookie: cookieA,
    });
    assert.equal(toggleOn.body.isActive, true);
    console.log(
      'PASS P3-3: Target CRUD, 0-check empty state, publicSlug invariant, duplicate 409, and toggle verified',
    );

    // 4. Cross-user isolation (all 9 endpoints must return 403)
    const crossResults = await Promise.all([
      api(`/targets/${targetAId}`, { method: 'GET', cookie: cookieB }),
      api(`/targets/${targetAId}`, {
        method: 'PATCH',
        cookie: cookieB,
        body: { name: 'Hacked' },
      }),
      api(`/targets/${targetAId}/toggle`, { method: 'PATCH', cookie: cookieB }),
      api(`/targets/${targetAId}`, { method: 'DELETE', cookie: cookieB }),
      api(`/targets/${targetAId}/check`, { method: 'POST', cookie: cookieB }),
      api(`/targets/${targetAId}/checks`, { method: 'GET', cookie: cookieB }),
      api(`/targets/${targetAId}/uptime`, { method: 'GET', cookie: cookieB }),
      api(`/targets/${targetAId}/response-times`, { method: 'GET', cookie: cookieB }),
      api(`/targets/${targetAId}/incidents`, { method: 'GET', cookie: cookieB }),
    ]);
    for (const r of crossResults) {
      assert.equal(r.status, 403);
    }
    console.log('PASS P3-4: All 9 cross-user access attempts rejected with 403');

    // 5. Manual check UP + Incident creation / duplicate prevention / resolution
    const check1 = await api(`/targets/${targetAId}/check`, {
      method: 'POST',
      cookie: cookieA,
    });
    assert.equal(check1.status, 200);
    assert.equal(check1.body.check.status, 'UP');
    assert.equal(check1.body.incident, null);

    await api(`/targets/${targetAId}`, {
      method: 'PATCH',
      cookie: cookieA,
      body: { url: 'https://example.com/webwatch-nonexistent-404-endpoint' },
    });

    const check2 = await api(`/targets/${targetAId}/check`, {
      method: 'POST',
      cookie: cookieA,
    });
    assert.equal(check2.status, 200);
    assert.equal(check2.body.check.status, 'DOWN');
    assert.equal(check2.body.incident.status, 'ONGOING');
    const incidentId = check2.body.incident.id;

    // Finding 4.1 DB test: PostgreSQL partial unique index MUST reject duplicate ONGOING insert (23505)
    let got23505 = false;
    try {
      await runDbQuery(
        `INSERT INTO incidents (target_id, started_at, status, description) VALUES ($1, now(), 'ONGOING', 'Duplicate test')`,
        [targetAId],
      );
    } catch (err) {
      if (err.code === '23505') got23505 = true;
    }
    assert.equal(
      got23505,
      true,
      'Partial unique index UQ_incidents_one_ongoing_per_target must block duplicate ONGOING incident',
    );

    // Repeated DOWN check updates existing incident without duplicates
    const check3 = await api(`/targets/${targetAId}/check`, {
      method: 'POST',
      cookie: cookieA,
    });
    assert.equal(check3.status, 200);
    assert.equal(check3.body.incident.id, incidentId);

    // Recover back to UP -> resolves incident
    await api(`/targets/${targetAId}`, {
      method: 'PATCH',
      cookie: cookieA,
      body: { url: 'https://example.com' },
    });
    const check4 = await api(`/targets/${targetAId}/check`, {
      method: 'POST',
      cookie: cookieA,
    });
    assert.equal(check4.status, 200);
    assert.equal(check4.body.check.status, 'UP');
    assert.equal(check4.body.incident.status, 'RESOLVED');
    assert.ok(check4.body.incident.resolvedAt !== null);

    // Finding 4.2 regression test: invalid incident status returns 400; pagination meta present
    const badStatus = await api('/incidents?status=INVALID', { cookie: cookieA });
    assert.equal(badStatus.status, 400);

    const allIncidents = await api('/incidents?page=1&limit=10', {
      cookie: cookieA,
    });
    assert.equal(allIncidents.status, 200);
    assert.equal(allIncidents.body.counts.ongoing, 0);
    assert.equal(allIncidents.body.counts.resolved, 1);
    assert.equal(allIncidents.body.meta.totalResolved, 1);
    console.log(
      'PASS P3-5: Incident lifecycle, partial unique index (23505), status validation (400), and pagination verified',
    );

    // 6. Uptime & Response-Time Analytics
    const uptimeRes = await api(`/targets/${targetAId}/uptime?period=24h`, {
      cookie: cookieA,
    });
    assert.equal(uptimeRes.body.selected.uptimePercentage, 50);
    assert.equal(uptimeRes.body.periods['7d'].uptimePercentage, 50);
    assert.equal(uptimeRes.body.periods['30d'].uptimePercentage, 50);

    const rtRes = await api(`/targets/${targetAId}/response-times?period=24h`, {
      cookie: cookieA,
    });
    assert.equal(rtRes.status, 200);
    assert.equal(rtRes.body.points.length, 4);
    assert.equal(rtRes.body.totalChecksInPeriod, 4);
    assert.ok(rtRes.body.averageResponseTime > 0);
    console.log('PASS P3-6: Uptime (24h/7d/30d = 50%) and response-time analytics verified');

    // 7. Finding 5.1 regression test: date-only from/to includes today; inverted from > to -> 400
    const todayUtc = new Date().toISOString().slice(0, 10);
    const sameDay = await api(
      `/targets/${targetAId}/checks?from=${todayUtc}&to=${todayUtc}`,
      { cookie: cookieA },
    );
    assert.equal(sameDay.status, 200);
    assert.equal(
      sameDay.body.meta.total,
      4,
      `Date-only filter from=${todayUtc}&to=${todayUtc} must include all 4 checks recorded today`,
    );

    const invertedRange = await api(
      `/targets/${targetAId}/checks?from=2026-12-31&to=2026-01-01`,
      { cookie: cookieA },
    );
    assert.equal(invertedRange.status, 400);

    const page1 = await api(`/targets/${targetAId}/checks?page=1&limit=2`, {
      cookie: cookieA,
    });
    assert.equal(page1.body.data.length, 2);
    assert.equal(page1.body.meta.totalPages, 2);

    const downOnly = await api(`/targets/${targetAId}/checks?status=DOWN`, {
      cookie: cookieA,
    });
    assert.equal(downOnly.body.data.length, 2);
    console.log(
      'PASS P3-7: Date-only end-of-day filter, inverted range (400), pagination, and status filter verified',
    );

    // 8. Dashboard summary & Public Status privacy
    const dashRes = await api('/dashboard/summary', { cookie: cookieA });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.body.summary.totalTargets, 1);
    assert.equal(dashRes.body.summary.upTargets, 1);
    assert.equal(dashRes.body.summary.overallUptimePercentage, 50);

    const pubRes = await api('/public/status/phase3-example-status');
    assert.equal(pubRes.status, 200);
    const pubStr = JSON.stringify(pubRes.body);
    assert.equal(pubStr.includes(USER_A_EMAIL), false);
    assert.equal(pubStr.includes('userId'), false);
    assert.equal(pubStr.includes('errorMessage'), false);

    await api(`/targets/${targetAId}`, {
      method: 'PATCH',
      cookie: cookieA,
      body: { isPublic: false },
    });
    const pubOff = await api('/public/status/phase3-example-status');
    assert.equal(pubOff.status, 404);
    console.log('PASS P3-8: Dashboard summary & Public Status privacy isolation verified');

    // 9. Finding 7.1 regression test: Delete target and directly verify PostgreSQL cascade cleanup
    const delA = await api(`/targets/${targetAId}`, {
      method: 'DELETE',
      cookie: cookieA,
    });
    assert.equal(delA.status, 200);

    const checksLeft = await runDbQuery(
      'SELECT COUNT(*)::int AS cnt FROM monitoring_checks WHERE target_id = $1',
      [targetAId],
    );
    const incidentsLeft = await runDbQuery(
      'SELECT COUNT(*)::int AS cnt FROM incidents WHERE target_id = $1',
      [targetAId],
    );
    assert.equal(checksLeft.rows[0].cnt, 0, 'Cascading delete must remove all monitoring_checks');
    assert.equal(incidentsLeft.rows[0].cnt, 0, 'Cascading delete must remove all incidents');
    console.log('PASS P3-9: PostgreSQL ON DELETE CASCADE verified directly (0 checks, 0 incidents remaining)');

    console.log('ALL_PHASE3_INTEGRATION_TESTS_PASSED');
  } finally {
    server.kill();
    await smtp.close();
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [
      [USER_A_EMAIL, USER_B_EMAIL],
    ]).catch(() => {});
  }
}

runIntegrationTests().catch((err) => {
  console.error('PHASE 3 INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
