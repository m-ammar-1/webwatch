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

const PORT = 3103;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const USER_EMAIL = 'test.admin.regular@webwatch.dev';
const ADMIN_EMAIL = 'test.admin.seeded@webwatch.dev';
const PASSWORD = 'Password123!';

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  const match = setCookie.match(/webwatch_token=([^;]+)/);
  return match ? `webwatch_token=${match[1]}` : null;
}

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Server at ${url} failed to start`);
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
      SMTP_USER: 'admin-test@webwatch.local',
      SMTP_PASSWORD: 'admin-test-password',
      SMTP_FROM: 'WebWatch <no-reply@webwatch.local>',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stderr.on('data', (d) => process.stderr.write(`[server-err] ${d}`));

  try {
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [
      [USER_EMAIL, ADMIN_EMAIL],
    ]);
    await waitForServer(BASE_URL);

    // 1. Unauthenticated requests to ALL admin endpoints must return 401 Unauthorized
    const adminEndpoints = [
      ['GET', '/admin/overview'],
      ['GET', '/admin/users'],
      ['GET', '/admin/targets'],
      ['GET', '/admin/incidents'],
      ['GET', '/admin/health'],
    ];
    for (const [method, route] of adminEndpoints) {
      const r = await api(route, { method });
      assert.equal(r.status, 401, `Expected 401 on unauthenticated ${method} ${route}`);
    }
    console.log('PASS ADMIN-1: Unauthenticated requests to all /admin/* endpoints -> 401');

    // 2. Registration cannot supply or assign role=ADMIN (forbidNonWhitelisted -> 400)
    const regEscalation = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Attempt Admin',
        email: USER_EMAIL,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        role: 'ADMIN',
      },
    });
    assert.equal(regEscalation.status, 400);

    // Normal registration creates role=USER strictly
    const regUser = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Regular User',
        email: USER_EMAIL,
        password: PASSWORD,
        confirmPassword: PASSWORD,
      },
    });
    assert.equal(regUser.status, 201);
    assert.equal(regUser.body.user.role, 'USER');
    const userId = regUser.body.user.id;

    // Verify OTP & log in as Regular USER
    const otp = smtp.getLastMessageFor(USER_EMAIL).otp;
    const verifyRes = await api('/auth/verify-email', {
      method: 'POST',
      body: { email: USER_EMAIL, otp },
    });
    assert.equal(verifyRes.status, 200);

    const loginUser = await api('/auth/login', {
      method: 'POST',
      body: { email: USER_EMAIL, password: PASSWORD },
    });
    assert.equal(loginUser.status, 200);
    assert.equal(loginUser.body.user.role, 'USER');
    const userCookie = extractCookie(loginUser.res);
    assert.ok(userCookie);
    console.log('PASS ADMIN-2: Registration rejects role=ADMIN and creates regular USER only');

    // 3. Regular USER calling any /admin/* endpoint receives 403 Forbidden
    for (const [method, route] of adminEndpoints) {
      const r = await api(route, { method, cookie: userCookie });
      assert.equal(r.status, 403, `Expected 403 for USER on ${method} ${route}`);
    }
    const userPatchStatus = await api(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      cookie: userCookie,
      body: { isActive: false },
    });
    assert.equal(userPatchStatus.status, 403);
    console.log('PASS ADMIN-3: Authenticated USER receives 403 Forbidden on all /admin/* endpoints');

    // 4. Regular USER cannot elevate their own role through any endpoint
    const selfPromoteAttempt = await api('/auth/profile', {
      method: 'PATCH',
      cookie: userCookie,
      body: { role: 'ADMIN' },
    });
    assert.ok(selfPromoteAttempt.status === 404 || selfPromoteAttempt.status === 403);
    const dbRoleCheck = await runDbQuery('SELECT role FROM users WHERE id = $1', [userId]);
    assert.equal(dbRoleCheck.rows[0].role, 'USER');
    console.log('PASS ADMIN-4: Regular USER cannot self-assign ADMIN role');

    // Create a target for the regular user so admin stats/lists see real data
    const createdTarget = await api('/targets', {
      method: 'POST',
      cookie: userCookie,
      body: { name: 'Admin Audit Target', url: 'https://example.com' },
    });
    assert.equal(createdTarget.status, 201);

    // 5. Create first ADMIN securely via CLI seed script (env-driven, never hardcoded)
    const seedExitCode = await new Promise((resolve, reject) => {
      const child = spawn('npm', ['run', 'admin:seed'], {
        cwd: BACKEND_DIR,
        shell: true,
        env: {
          ...process.env,
          ADMIN_NAME: 'Seeded Test Admin',
          ADMIN_EMAIL,
          ADMIN_PASSWORD: PASSWORD,
        },
        stdio: 'pipe',
      });
      let output = '';
      child.stdout.on('data', (d) => (output += d.toString()));
      child.stderr.on('data', (d) => (output += d.toString()));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code !== 0) reject(new Error(`admin:seed exited ${code}: ${output}`));
        else resolve(code);
      });
    });
    assert.equal(seedExitCode, 0);

    const loginAdmin = await api('/auth/login', {
      method: 'POST',
      body: { email: ADMIN_EMAIL, password: PASSWORD },
    });
    assert.equal(loginAdmin.status, 200);
    assert.equal(loginAdmin.body.user.role, 'ADMIN');
    const adminCookie = extractCookie(loginAdmin.res);
    const adminId = loginAdmin.body.user.id;
    assert.ok(adminCookie);
    // Verify the signed JWT payload includes the updated uppercase ADMIN role
    const jwtRaw = adminCookie.replace(/^webwatch_token=/, '');
    const jwtPayload = JSON.parse(
      Buffer.from(jwtRaw.split('.')[1], 'base64url').toString('utf8'),
    );
    assert.equal(jwtPayload.role, 'ADMIN', 'Expected JWT payload to contain role=ADMIN');
    console.log('PASS ADMIN-5: Secure CLI admin:seed creates verified ADMIN & JWT includes role=ADMIN');

    // 6. Admin overview returns real PostgreSQL counts
    const overview = await api('/admin/overview', { cookie: adminCookie });
    assert.equal(overview.status, 200);
    const dbCounts = await runDbQuery(`
      SELECT
        (SELECT COUNT(*)::int FROM users) AS total_users,
        (SELECT COUNT(*)::int FROM monitored_targets) AS total_targets,
        (SELECT COUNT(*)::int FROM monitored_targets WHERE is_active = true) AS active_targets,
        (SELECT COUNT(*)::int FROM incidents WHERE status = 'ONGOING') AS ongoing_incidents
    `);
    assert.equal(overview.body.totalUsers, dbCounts.rows[0].total_users);
    assert.equal(overview.body.totalTargets, dbCounts.rows[0].total_targets);
    assert.equal(overview.body.activeTargets, dbCounts.rows[0].active_targets);
    assert.equal(overview.body.ongoingIncidents, dbCounts.rows[0].ongoing_incidents);
    console.log('PASS ADMIN-6: GET /admin/overview matches exact live PostgreSQL counts');

    // 7. Admin users, targets, incidents, and health endpoints return safe real data (zero secrets)
    const usersList = await api(`/admin/users?search=${encodeURIComponent(USER_EMAIL)}`, {
      cookie: adminCookie,
    });
    assert.equal(usersList.status, 200);
    assert.equal(usersList.body.data.length, 1);
    assert.equal(usersList.body.data[0].email, USER_EMAIL);
    assert.equal('password' in usersList.body.data[0], false);
    assert.equal('emailOtpHash' in usersList.body.data[0], false);

    const targetsList = await api('/admin/targets?search=Admin%20Audit%20Target', {
      cookie: adminCookie,
    });
    assert.equal(targetsList.status, 200);
    assert.equal(targetsList.body.data.length, 1);
    assert.equal(targetsList.body.data[0].owner.email, USER_EMAIL);

    const incidentsList = await api('/admin/incidents', { cookie: adminCookie });
    assert.equal(incidentsList.status, 200);
    assert.ok(Array.isArray(incidentsList.body.data));

    const healthRes = await api('/admin/health', { cookie: adminCookie });
    assert.equal(healthRes.status, 200);
    assert.ok(['OPERATIONAL', 'DEGRADED'].includes(healthRes.body.overallStatus));
    assert.equal(healthRes.body.backend.status, 'UP');
    assert.equal(healthRes.body.database.status, 'UP');
    assert.equal(healthRes.rawText.includes(process.env.JWT_SECRET || '___'), false);
    if (process.env.DB_PASSWORD) {
      assert.equal(healthRes.rawText.includes(process.env.DB_PASSWORD), false);
    }
    console.log('PASS ADMIN-7: Users, Targets, Incidents & Health APIs verified with zero secret leaks');

    // 8. Admin cannot deactivate own account; deactivating USER immediately blocks session & login
    const selfDeactivate = await api(`/admin/users/${adminId}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: false },
    });
    assert.equal(selfDeactivate.status, 400);

    const deactivateUser = await api(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: false },
    });
    assert.equal(deactivateUser.status, 200);
    assert.equal(deactivateUser.body.user.isActive, false);

    // Existing USER JWT cookie is immediately rejected
    const revokedProfile = await api('/auth/profile', { cookie: userCookie });
    assert.equal(revokedProfile.status, 401);

    // Deactivated USER cannot log in
    const blockedLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: USER_EMAIL, password: PASSWORD },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.code, 'ACCOUNT_DEACTIVATED');

    // Reactivating USER restores access cleanly
    const reactivateUser = await api(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { isActive: true },
    });
    assert.equal(reactivateUser.status, 200);
    const restoredLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: USER_EMAIL, password: PASSWORD },
    });
    assert.equal(restoredLogin.status, 200);
    console.log('PASS ADMIN-8: Account deactivation immediately revokes JWT & login; reactivation restores access');

    console.log('ALL_ADMIN_RBAC_TESTS_PASSED');
  } finally {
    server.kill();
    await smtp.close();
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [
      [USER_EMAIL, ADMIN_EMAIL],
    ]).catch(() => {});
  }
}

runTests().catch((err) => {
  console.error('ADMIN RBAC TEST FAILED:', err);
  process.exit(1);
});
