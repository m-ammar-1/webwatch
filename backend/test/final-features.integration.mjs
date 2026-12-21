import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import { startMockSmtpServer } from './mock-smtp.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_DIR, '.env') });

const PORT = 3104;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const ADMIN_A = 'test.final.admina@webwatch.dev';
const USER_B = 'test.final.userb@webwatch.dev';
const RESET_USER = 'test.final.reset@webwatch.dev';
const NOTIF_USER = 'test.final.notif@webwatch.dev';
const ALL_EMAILS = [ADMIN_A, USER_B, RESET_USER, NOTIF_USER];
const PASS_1 = 'InitialPass123!';
const PASS_2 = 'UpdatedPass456!';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  const match = setCookie.match(/webwatch_token=([^;]+)/);
  return match ? `webwatch_token=${match[1]}` : null;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Server at ${url} did not become ready`);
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

async function api(route, { method = 'GET', cookie = '', body } = {}) {
  const headers = { Connection: 'close' };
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
  return { status: res.status, res, body: json, rawText: text };
}

async function registerVerifyLogin(smtp, name, email, password) {
  const reg = await api('/auth/register', {
    method: 'POST',
    body: { name, email, password, confirmPassword: password },
  });
  assert.equal(reg.status, 201);
  const otp = smtp.getLastMessageFor(email)?.otp;
  assert.match(otp || '', /^\d{6}$/);
  const ver = await api('/auth/verify-email', {
    method: 'POST',
    body: { email, otp },
  });
  assert.equal(ver.status, 200);
  const login = await api('/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(login.status, 200);
  return {
    id: login.body.user.id,
    cookie: extractCookie(login.res),
  };
}

async function runTests() {
  const smtp = await startMockSmtpServer();

  const server = spawn('node', ['dist/main'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtp.port),
      SMTP_SECURE: 'false',
      SMTP_USER: 'final-test@webwatch.local',
      SMTP_PASSWORD: 'final-test-password',
      SMTP_FROM: 'WebWatch <no-reply@webwatch.local>',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server-err] ${d}`));

  try {
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [ALL_EMAILS]);
    await waitForServer(BASE_URL);

    // 1. Swagger / OpenAPI JSON endpoint check
    const swaggerRes = await fetch(`${BASE_URL}/api/docs-json`);
    assert.equal(swaggerRes.status, 200);
    const swaggerJson = await swaggerRes.json();
    assert.equal(swaggerJson.info.title, 'WebWatch API');
    assert.ok(swaggerJson.paths['/auth/forgot-password']);
    assert.ok(swaggerJson.paths['/admin/users/{id}/role']);
    console.log('PASS FINAL-1: Swagger OpenAPI /api/docs-json returns valid spec');

    // 2. Admin Promotion & Demotion (Phase 2)
    const adminA = await registerVerifyLogin(smtp, 'Admin A', ADMIN_A, PASS_1);
    const userB = await registerVerifyLogin(smtp, 'User B', USER_B, PASS_1);

    // Promote Admin A via DB (simulating initial CLI seed)
    await runDbQuery(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [adminA.id]);

    // Regular User B cannot promote anyone
    const userPromoteAttempt = await api(`/admin/users/${userB.id}/role`, {
      method: 'PATCH',
      cookie: userB.cookie,
      body: { role: 'ADMIN' },
    });
    assert.equal(userPromoteAttempt.status, 403);

    // Admin A cannot self-demote
    const selfDemote = await api(`/admin/users/${adminA.id}/role`, {
      method: 'PATCH',
      cookie: adminA.cookie,
      body: { role: 'USER' },
    });
    assert.equal(selfDemote.status, 400);

    // Admin A promotes User B -> ADMIN
    const promoteB = await api(`/admin/users/${userB.id}/role`, {
      method: 'PATCH',
      cookie: adminA.cookie,
      body: { role: 'ADMIN' },
    });
    assert.equal(promoteB.status, 200);
    assert.equal(promoteB.body.user.role, 'ADMIN');

    // User B immediately gains Admin API access (DB-backed JwtStrategy!)
    const bAdminCheck = await api('/admin/overview', { cookie: userB.cookie });
    assert.equal(bAdminCheck.status, 200);

    // Admin A demotes User B -> USER
    const demoteB = await api(`/admin/users/${userB.id}/role`, {
      method: 'PATCH',
      cookie: adminA.cookie,
      body: { role: 'USER' },
    });
    assert.equal(demoteB.status, 200);
    assert.equal(demoteB.body.user.role, 'USER');

    // User B immediately loses Admin API access -> 403
    const bRevoked = await api('/admin/overview', { cookie: userB.cookie });
    assert.equal(bRevoked.status, 403);
    console.log('PASS FINAL-2: Admin promote/demote, self-demotion guard & immediate RBAC enforcement verified');

    // 3. Forgot Password, Reset OTP & Session Invalidation (Phase 3)
    const resetUser = await registerVerifyLogin(smtp, 'Reset User', RESET_USER, PASS_1);

    // Generic response for non-existent email (no enumeration)
    const unknownForgot = await api('/auth/forgot-password', {
      method: 'POST',
      body: { email: 'does.not.exist.anywhere@webwatch.dev' },
    });
    assert.equal(unknownForgot.status, 200);

    // Request reset code for real user
    const reqReset = await api('/auth/forgot-password', {
      method: 'POST',
      body: { email: RESET_USER },
    });
    assert.equal(reqReset.status, 200);
    const resetMsg = smtp.getLastMessageFor(RESET_USER);
    assert.ok(resetMsg && resetMsg.rawData.includes('password reset code'), 'Expected reset OTP email');
    const resetOtpMatch = resetMsg.rawData.match(/password reset code is:\s*(\d{6})/i);
    assert.ok(resetOtpMatch, 'Expected 6-digit reset OTP in email body');
    const resetOtp = resetOtpMatch[1];
    assert.equal(reqReset.rawText.includes(resetOtp), false, 'Reset OTP must never appear in response');

    // Cooldown enforced on immediate second request
    const tooFastReset = await api('/auth/forgot-password', {
      method: 'POST',
      body: { email: RESET_USER },
    });
    assert.equal(tooFastReset.status, 429);

    // Wrong OTP rejected with remainingAttempts
    const wrongOtp = resetOtp === '000000' ? '111111' : '000000';
    const badReset = await api('/auth/reset-password', {
      method: 'POST',
      body: {
        email: RESET_USER,
        otp: wrongOtp,
        newPassword: PASS_2,
        confirmPassword: PASS_2,
      },
    });
    assert.equal(badReset.status, 400);
    assert.equal(badReset.body.remainingAttempts, 4);

    // Valid OTP resets password, does NOT auto-login, and invalidates existing JWT cookie!
    const okReset = await api('/auth/reset-password', {
      method: 'POST',
      body: {
        email: RESET_USER,
        otp: resetOtp,
        newPassword: PASS_2,
        confirmPassword: PASS_2,
      },
    });
    assert.equal(okReset.status, 200);

    // Existing JWT cookie from before password reset MUST now fail with 401!
    const staleSession = await api('/auth/profile', { cookie: resetUser.cookie });
    assert.equal(staleSession.status, 401);

    // Reset OTP cannot be reused
    const reuseReset = await api('/auth/reset-password', {
      method: 'POST',
      body: {
        email: RESET_USER,
        otp: resetOtp,
        newPassword: PASS_2,
        confirmPassword: PASS_2,
      },
    });
    assert.equal(reuseReset.status, 400);

    // Old password rejected, new password succeeds
    const oldPwLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: RESET_USER, password: PASS_1 },
    });
    assert.equal(oldPwLogin.status, 401);

    const newPwLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: RESET_USER, password: PASS_2 },
    });
    assert.equal(newPwLogin.status, 200);
    console.log('PASS FINAL-3: Forgot/Reset Password OTP, cooldown, single-use & JWT session invalidation verified');

    // 4. Incident Email Notifications, Deduplication, Preference Toggle & Graceful SMTP Failure (Phase 4)
    const notifUser = await registerVerifyLogin(smtp, 'Notif User', NOTIF_USER, PASS_1);

    // Create a target and simulate UP -> DOWN -> DOWN -> UP via real backend check against example.com
    const targetRes = await api('/targets', {
      method: 'POST',
      cookie: notifUser.cookie,
      body: { name: 'Alert Test Target', url: 'https://example.com/webwatch-nonexistent-404-notif' },
    });
    assert.equal(targetRes.status, 201);
    const targetId = targetRes.body.id;

    const countNotifEmails = () =>
      smtp.messages.filter(
        (m) =>
          m.rcptTo.some((r) => r.toLowerCase().includes(NOTIF_USER)) &&
          (m.rawData.includes('[WebWatch Alert]') || m.rawData.includes('[WebWatch Recovered]')),
      );

    // First DOWN check -> opens incident + sends 1 DOWN alert email
    const down1 = await api(`/targets/${targetId}/check`, {
      method: 'POST',
      cookie: notifUser.cookie,
    });
    assert.equal(down1.status, 200);
    assert.equal(down1.body.check.status, 'DOWN');
    assert.equal(countNotifEmails().length, 1);
    assert.ok(countNotifEmails()[0].rawData.includes('[WebWatch Alert]'));

    // Second DOWN check on same ongoing incident -> MUST NOT send duplicate email
    const down2 = await api(`/targets/${targetId}/check`, {
      method: 'POST',
      cookie: notifUser.cookie,
    });
    assert.equal(down2.status, 200);
    assert.equal(countNotifEmails().length, 1, 'Repeated DOWN must not send duplicate alert');

    // Switch URL back to working https://example.com -> recovery sends 1 RECOVERY email
    await api(`/targets/${targetId}`, {
      method: 'PATCH',
      cookie: notifUser.cookie,
      body: { url: 'https://example.com' },
    });
    const up1 = await api(`/targets/${targetId}/check`, {
      method: 'POST',
      cookie: notifUser.cookie,
    });
    assert.equal(up1.status, 200);
    assert.equal(up1.body.check.status, 'UP');
    assert.equal(countNotifEmails().length, 2);
    assert.ok(countNotifEmails()[1].rawData.includes('[WebWatch Recovered]'));

    // Disable email notifications -> subsequent DOWN sends 0 emails
    const disableNotif = await api('/auth/notifications', {
      method: 'PATCH',
      cookie: notifUser.cookie,
      body: { emailNotificationsEnabled: false },
    });
    assert.equal(disableNotif.status, 200);
    assert.equal(disableNotif.body.user.emailNotificationsEnabled, false);

    await api(`/targets/${targetId}`, {
      method: 'PATCH',
      cookie: notifUser.cookie,
      body: { url: 'https://example.com/webwatch-nonexistent-404-muted' },
    });
    const mutedDown = await api(`/targets/${targetId}/check`, {
      method: 'POST',
      cookie: notifUser.cookie,
    });
    assert.equal(mutedDown.status, 200);
    assert.equal(countNotifEmails().length, 2, 'Muted notifications must not send email');

    // Re-enable notifications & simulate SMTP failure -> check & incident resolution still succeed!
    await api('/auth/notifications', {
      method: 'PATCH',
      cookie: notifUser.cookie,
      body: { emailNotificationsEnabled: true },
    });
    await api(`/targets/${targetId}`, {
      method: 'PATCH',
      cookie: notifUser.cookie,
      body: { url: 'https://example.com' },
    });
    smtp.setFailMode(true);
    const upWithSmtpDown = await api(`/targets/${targetId}/check`, {
      method: 'POST',
      cookie: notifUser.cookie,
    });
    assert.equal(upWithSmtpDown.status, 200, 'SMTP failure must never crash monitoring check');
    assert.equal(upWithSmtpDown.body.check.status, 'UP');
    smtp.setFailMode(false);
    console.log('PASS FINAL-4: Incident DOWN/RECOVERY emails, deduplication, user toggle & SMTP failure isolation verified');

    // 5. System Health Endpoint Verification (Part 5: Backend, DB, Scheduler Heartbeat, Email SMTP Verify)
    // Seed a fresh scheduler heartbeat & verify OPERATIONAL, then stale heartbeat -> OVERDUE / DEGRADED
    await runDbQuery(
      `INSERT INTO system_heartbeats (service_key, last_run_at, last_success_at, last_status, targets_processed, successful_checks, failed_checks, last_duration_ms)
       VALUES ('monitoring_scheduler', NOW(), NOW(), 'OK', 3, 2, 1, 240)
       ON CONFLICT (service_key) DO UPDATE SET
         last_run_at = NOW(), last_success_at = NOW(), last_status = 'OK',
         targets_processed = 3, successful_checks = 2, failed_checks = 1, last_duration_ms = 240`,
    );

    const healthOk = await api('/admin/health?refresh=true', { cookie: adminA.cookie });
    assert.equal(healthOk.status, 200);
    assert.equal(healthOk.body.overallStatus, 'OPERATIONAL');
    assert.equal(healthOk.body.backend.status, 'UP');
    assert.equal(healthOk.body.database.status, 'UP');
    assert.equal(healthOk.body.scheduler.healthStatus, 'OPERATIONAL');
    assert.equal(healthOk.body.scheduler.targetsProcessed, 3);
    assert.equal(healthOk.body.scheduler.expectedIntervalSeconds, 60);
    assert.equal(healthOk.body.email.configured, true);
    assert.equal(healthOk.body.email.status, 'OPERATIONAL');

    // Simulate overdue/sleeping scheduler (last cycle 5 minutes ago) -> must report OVERDUE & DEGRADED
    await runDbQuery(
      `UPDATE system_heartbeats SET last_run_at = NOW() - INTERVAL '5 minutes', last_success_at = NOW() - INTERVAL '5 minutes'
       WHERE service_key = 'monitoring_scheduler'`,
    );
    const healthOverdue = await api('/admin/health', { cookie: adminA.cookie });
    assert.equal(healthOverdue.status, 200);
    assert.equal(healthOverdue.body.scheduler.healthStatus, 'OVERDUE');
    assert.equal(healthOverdue.body.overallStatus, 'DEGRADED');
    console.log('PASS FINAL-5: System Health real DB/SMTP/Scheduler heartbeat & overdue/sleep detection verified');

    // 6. Verify Brevo HTTPS API email provider works over HTTP/HTTPS without SMTP ports
    const brevoReceived = [];
    const mockBrevo = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/v3/account') {
        assert.equal(req.headers['api-key'], 'test-brevo-key');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ email: 'sender@webwatch.dev' }));
        return;
      }
      if (req.method === 'POST' && req.url === '/v3/smtp/email') {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          assert.equal(req.headers['api-key'], 'test-brevo-key');
          brevoReceived.push(JSON.parse(body));
          res.writeHead(201, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ messageId: '<mock-brevo-1>' }));
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((r) => mockBrevo.listen(0, '127.0.0.1', r));
    const brevoPort = mockBrevo.address().port;
    const brevoBackendPort = 3106;
    const brevoEmail = 'test.final.brevo@webwatch.dev';
    const brevoServer = spawn('node', ['dist/main'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        PORT: String(brevoBackendPort),
        EMAIL_PROVIDER: 'brevo',
        BREVO_API_KEY: 'test-brevo-key',
        EMAIL_FROM_EMAIL: 'sender@webwatch.dev',
        EMAIL_FROM_NAME: 'WebWatch',
        BREVO_API_BASE_URL: `http://127.0.0.1:${brevoPort}/v3`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await runDbQuery('DELETE FROM users WHERE email = $1', [brevoEmail]);
      await waitForServer(`http://127.0.0.1:${brevoBackendPort}`);
      const regBrevo = await fetch(`http://127.0.0.1:${brevoBackendPort}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Brevo HTTPS User',
          email: brevoEmail,
          password: PASS_1,
          confirmPassword: PASS_1,
        }),
      });
      assert.equal(regBrevo.status, 201);
      assert.equal(brevoReceived.length, 1);
      assert.equal(brevoReceived[0].to[0].email, brevoEmail);
      assert.ok(brevoReceived[0].htmlContent.includes('WEBWATCH'));
      console.log('PASS FINAL-6: Brevo HTTPS API delivery verified over port 443-style REST endpoint');
    } finally {
      brevoServer.kill();
      await new Promise((r) => mockBrevo.close(r));
      await runDbQuery('DELETE FROM users WHERE email = $1', [brevoEmail]).catch(() => {});
    }

    console.log('ALL_FINAL_FEATURE_TESTS_PASSED');
  } finally {
    server.kill();
    await smtp.close();
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [ALL_EMAILS]).catch(() => {});
  }
}

runTests().catch((err) => {
  console.error('FINAL FEATURE TEST FAILED:', err);
  process.exit(1);
});
