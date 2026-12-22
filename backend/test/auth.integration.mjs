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

const PORT = 3101;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const UNCONFIGURED_PORT = 3102;
const UNCONFIGURED_URL = `http://127.0.0.1:${UNCONFIGURED_PORT}`;

const TEST_EMAILS = [
  'test.otp.primary@webwatch.dev',
  'test.otp.expired@webwatch.dev',
  'test.otp.attempts@webwatch.dev',
  'test.otp.resend@webwatch.dev',
  'test.otp.smtpfail@webwatch.dev',
  'test.otp.existing@webwatch.dev',
  'test.otp.unconfigured@webwatch.dev',
];

function extractCookie(res) {
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  const match = setCookie.match(/webwatch_token=([^;]+)/);
  return { raw: setCookie, pair: match ? `webwatch_token=${match[1]}` : '' };
}

async function waitForServer(url, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return;
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Backend server at ${url} failed to start in time`);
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

async function postJson(baseUrl, route, body, cookie = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${route}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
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
  let serverLogs = '';

  const server = spawn('node', ['dist/main'], {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(smtp.port),
      SMTP_SECURE: 'false',
      SMTP_USER: 'mock-smtp@webwatch.local',
      SMTP_PASSWORD: 'mock-smtp-password',
      SMTP_FROM: 'WebWatch <no-reply@webwatch.local>',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  server.stdout.on('data', (d) => {
    serverLogs += d.toString('utf8');
  });
  server.stderr.on('data', (d) => {
    serverLogs += d.toString('utf8');
    process.stderr.write(`[server-err] ${d}`);
  });

  let unconfiguredServer = null;

  try {
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [TEST_EMAILS]);
    await waitForServer(BASE_URL);

    // 1. Health & unauthenticated profile check
    const healthRes = await fetch(`${BASE_URL}/health`);
    assert.equal(healthRes.status, 200);
    const unauthRes = await fetch(`${BASE_URL}/auth/profile`);
    assert.equal(unauthRes.status, 401);
    console.log('PASS OTP-1: GET /health -> 200 & unauthenticated /auth/profile -> 401');

    // 2. Mismatched passwords rejected cleanly
    const mismatch = await postJson(BASE_URL, '/auth/register', {
      name: 'Test Student',
      email: TEST_EMAILS[0],
      password: 'Password123!',
      confirmPassword: 'DifferentPassword!',
    });
    assert.equal(mismatch.status, 400);
    console.log('PASS OTP-2: Mismatched passwords on register -> 400');

    // 3. Valid registration creates unverified user, sends OTP via SMTP, does NOT set auth cookie or expose OTP
    const reg = await postJson(BASE_URL, '/auth/register', {
      name: 'Primary OTP User',
      email: TEST_EMAILS[0],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.requiresEmailVerification, true);
    assert.equal(reg.body.user.email, TEST_EMAILS[0]);
    assert.equal(reg.body.user.emailVerified, false);
    assert.equal('password' in reg.body.user, false);
    assert.equal('emailOtpHash' in reg.body.user, false);
    assert.equal(extractCookie(reg.res), null, 'Unverified register must NOT set auth cookie');

    const sentMsg = smtp.getLastMessageFor(TEST_EMAILS[0]);
    assert.ok(sentMsg, 'Expected SMTP email to be delivered');
    assert.match(sentMsg.otp, /^\d{6}$/, 'Expected 6-digit numeric OTP in email');
    assert.ok(sentMsg.rawData.includes('WEBWATCH'), 'Expected WebWatch branding in HTML email');
    assert.ok(sentMsg.rawData.includes('10 minutes'), 'Expected 10-minute expiry notice in email');
    assert.equal(
      reg.rawText.includes(sentMsg.otp),
      false,
      'Plaintext OTP must NEVER appear in API response',
    );
    assert.equal(
      serverLogs.includes(sentMsg.otp),
      false,
      'Plaintext OTP must NEVER appear in server logs',
    );

    // Verify password & OTP hash are bcrypt-hashed in PostgreSQL (never plaintext)
    const dbRow = await runDbQuery(
      `SELECT email_verified, LEFT(password, 7) AS pw_prefix, LEFT(email_otp_hash, 7) AS otp_prefix,
              email_otp_hash, email_otp_expires_at, email_otp_attempts, email_otp_last_sent_at
       FROM users WHERE email = $1`,
      [TEST_EMAILS[0]],
    );
    assert.equal(dbRow.rows[0].email_verified, false);
    assert.equal(dbRow.rows[0].pw_prefix, '$2b$10$');
    assert.equal(dbRow.rows[0].otp_prefix, '$2b$10$');
    assert.notEqual(dbRow.rows[0].email_otp_hash, sentMsg.otp);
    assert.ok(dbRow.rows[0].email_otp_expires_at);
    assert.equal(dbRow.rows[0].email_otp_attempts, 0);
    console.log('PASS OTP-3: Valid registration sends OTP email, hashes OTP in DB, no auto-login, no OTP leak');

    // 4. Duplicate email (case-insensitive) -> 409
    const dup = await postJson(BASE_URL, '/auth/register', {
      name: 'Dup User',
      email: TEST_EMAILS[0].toUpperCase(),
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(dup.status, 409);
    console.log('PASS OTP-4: Duplicate email registration -> 409');

    // 5. Unverified user cannot log in (wrong password -> 401; right password -> 403 EMAIL_NOT_VERIFIED)
    const badPwUnverified = await postJson(BASE_URL, '/auth/login', {
      email: TEST_EMAILS[0],
      password: 'WrongPassword!',
    });
    assert.equal(badPwUnverified.status, 401);

    const blockedLogin = await postJson(BASE_URL, '/auth/login', {
      email: TEST_EMAILS[0],
      password: 'Password123!',
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.code, 'EMAIL_NOT_VERIFIED');
    assert.equal(extractCookie(blockedLogin.res), null);
    console.log('PASS OTP-5: Unverified user rejected on login (403 EMAIL_NOT_VERIFIED; wrong pw -> 401)');

    // 6. Incorrect OTP is rejected and increments attempt counter
    const wrongOtp = sentMsg.otp === '000000' ? '111111' : '000000';
    const badVerify = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[0],
      otp: wrongOtp,
    });
    assert.equal(badVerify.status, 400);
    assert.equal(badVerify.body.code, 'OTP_INVALID');
    assert.equal(badVerify.body.remainingAttempts, 4);
    console.log('PASS OTP-6: Incorrect OTP rejected with remainingAttempts = 4');

    // 7. Correct OTP verifies the account and clears OTP hash (single-use)
    const goodVerify = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[0],
      otp: sentMsg.otp,
    });
    assert.equal(goodVerify.status, 200);
    assert.equal(goodVerify.body.user.emailVerified, true);

    const afterVerifyDb = await runDbQuery(
      'SELECT email_verified, email_otp_hash, email_otp_expires_at, email_otp_attempts FROM users WHERE email = $1',
      [TEST_EMAILS[0]],
    );
    assert.equal(afterVerifyDb.rows[0].email_verified, true);
    assert.equal(afterVerifyDb.rows[0].email_otp_hash, null);
    assert.equal(afterVerifyDb.rows[0].email_otp_expires_at, null);
    assert.equal(afterVerifyDb.rows[0].email_otp_attempts, 0);
    console.log('PASS OTP-7: Correct OTP verifies account and clears OTP columns');

    // 8. OTP cannot be reused
    const reuseVerify = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[0],
      otp: sentMsg.otp,
    });
    assert.equal(reuseVerify.status, 400);
    console.log('PASS OTP-8: Verified OTP cannot be reused -> 400');

    // 9. Verified user can log in normally, access /auth/profile, and log out
    const login = await postJson(BASE_URL, '/auth/login', {
      email: TEST_EMAILS[0],
      password: 'Password123!',
    });
    assert.equal(login.status, 200);
    const loginCookie = extractCookie(login.res);
    assert.ok(loginCookie?.raw.toLowerCase().includes('httponly'));

    const profile = await fetch(`${BASE_URL}/auth/profile`, {
      headers: { Cookie: loginCookie.pair },
    });
    assert.equal(profile.status, 200);
    const profileBody = await profile.json();
    assert.equal(profileBody.user.email, TEST_EMAILS[0]);
    assert.equal(profileBody.user.emailVerified, true);

    const logout = await fetch(`${BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: { Cookie: loginCookie.pair },
    });
    assert.equal(logout.status, 200);
    assert.ok(extractCookie(logout)?.raw.includes('webwatch_token=;'));
    console.log('PASS OTP-9: Verified user logs in -> HttpOnly JWT cookie -> /auth/profile -> /auth/logout');

    // 10. Expired OTP is rejected cleanly
    const regExp = await postJson(BASE_URL, '/auth/register', {
      name: 'Expired User',
      email: TEST_EMAILS[1],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(regExp.status, 201);
    const expOtp = smtp.getLastMessageFor(TEST_EMAILS[1]).otp;
    await runDbQuery(
      `UPDATE users SET email_otp_expires_at = NOW() - INTERVAL '1 minute' WHERE email = $1`,
      [TEST_EMAILS[1]],
    );
    const expVerify = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[1],
      otp: expOtp,
    });
    assert.equal(expVerify.status, 400);
    assert.equal(expVerify.body.code, 'OTP_EXPIRED');
    console.log('PASS OTP-10: Expired OTP rejected with 400 OTP_EXPIRED');

    // 11. Resend cooldown enforced (60s) & resending invalidates previous OTP
    const regResend = await postJson(BASE_URL, '/auth/register', {
      name: 'Resend User',
      email: TEST_EMAILS[3],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(regResend.status, 201);
    const firstOtp = smtp.getLastMessageFor(TEST_EMAILS[3]).otp;

    // Immediate resend must be blocked by 60-second cooldown
    const tooSoon = await postJson(BASE_URL, '/auth/resend-otp', {
      email: TEST_EMAILS[3],
    });
    assert.equal(tooSoon.status, 429);
    assert.equal(tooSoon.body.code, 'OTP_RESEND_COOLDOWN');
    assert.ok(tooSoon.body.retryAfterSeconds > 0 && tooSoon.body.retryAfterSeconds <= 60);

    // Move last_sent_at back 65 seconds and resend cleanly
    await runDbQuery(
      `UPDATE users SET email_otp_last_sent_at = NOW() - INTERVAL '65 seconds' WHERE email = $1`,
      [TEST_EMAILS[3]],
    );
    const resent = await postJson(BASE_URL, '/auth/resend-otp', {
      email: TEST_EMAILS[3],
    });
    assert.equal(resent.status, 200);
    const secondOtp = smtp.getLastMessageFor(TEST_EMAILS[3]).otp;
    assert.match(secondOtp, /^\d{6}$/);

    // Old OTP must fail if different from new OTP
    if (firstOtp !== secondOtp) {
      const oldTry = await postJson(BASE_URL, '/auth/verify-email', {
        email: TEST_EMAILS[3],
        otp: firstOtp,
      });
      assert.equal(oldTry.status, 400);
    }
    // New OTP must succeed
    const newTry = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[3],
      otp: secondOtp,
    });
    assert.equal(newTry.status, 200);
    console.log('PASS OTP-11: 60s resend cooldown enforced & previous OTP invalidated on resend');

    // 12. Too many incorrect attempts (5) lock out current OTP cleanly
    const regMax = await postJson(BASE_URL, '/auth/register', {
      name: 'Max Attempts User',
      email: TEST_EMAILS[2],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(regMax.status, 201);
    const realOtp = smtp.getLastMessageFor(TEST_EMAILS[2]).otp;
    const wrongCode = realOtp === '999999' ? '888888' : '999999';

    for (let attempt = 1; attempt <= 4; attempt++) {
      const r = await postJson(BASE_URL, '/auth/verify-email', {
        email: TEST_EMAILS[2],
        otp: wrongCode,
      });
      assert.equal(r.status, 400);
    }
    // 5th wrong attempt triggers lockout
    const fifth = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[2],
      otp: wrongCode,
    });
    assert.equal(fifth.status, 429);
    assert.equal(fifth.body.code, 'OTP_MAX_ATTEMPTS');

    // Even the real OTP is now rejected because 5 attempts invalidated it
    const afterLockout = await postJson(BASE_URL, '/auth/verify-email', {
      email: TEST_EMAILS[2],
      otp: realOtp,
    });
    assert.equal(afterLockout.status, 429);
    console.log('PASS OTP-12: 5 failed attempts invalidate OTP and block further guesses (429)');

    // 13. Pre-existing verified accounts (like migrated accounts) continue to log in seamlessly
    const regExisting = await postJson(BASE_URL, '/auth/register', {
      name: 'Existing Migrated User',
      email: TEST_EMAILS[5],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(regExisting.status, 201);
    // Simulate pre-migration state where migration set email_verified = true and OTP columns NULL
    await runDbQuery(
      `UPDATE users SET email_verified = true, email_otp_hash = NULL, email_otp_expires_at = NULL WHERE email = $1`,
      [TEST_EMAILS[5]],
    );
    const existingLogin = await postJson(BASE_URL, '/auth/login', {
      email: TEST_EMAILS[5],
      password: 'Password123!',
    });
    assert.equal(existingLogin.status, 200);
    assert.equal(existingLogin.body.user.emailVerified, true);
    console.log('PASS OTP-13: Existing verified accounts log in normally without OTP friction');

    // 14. SMTP delivery rejection fails cleanly (503) and rolls back unverified user creation
    smtp.setFailMode(true);
    const smtpFail = await postJson(BASE_URL, '/auth/register', {
      name: 'SMTP Fail User',
      email: TEST_EMAILS[4],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(smtpFail.status, 503);
    const orphanCheck = await runDbQuery('SELECT id FROM users WHERE email = $1', [
      TEST_EMAILS[4],
    ]);
    assert.equal(orphanCheck.rowCount, 0, 'Failed SMTP register must roll back DB insert');
    smtp.setFailMode(false);
    console.log('PASS OTP-14: SMTP failure returns 503 and rolls back registration transaction');

    // 15. Unconfigured SMTP returns clear 503 error (never pretends email was sent)
    unconfiguredServer = spawn('node', ['dist/main'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        PORT: String(UNCONFIGURED_PORT),
        SMTP_HOST: '',
        SMTP_PORT: '',
        SMTP_USER: '',
        SMTP_PASSWORD: '',
        SMTP_FROM: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForServer(UNCONFIGURED_URL);
    const unconfRes = await postJson(UNCONFIGURED_URL, '/auth/register', {
      name: 'No SMTP User',
      email: TEST_EMAILS[6],
      password: 'Password123!',
      confirmPassword: 'Password123!',
    });
    assert.equal(unconfRes.status, 503);
    assert.ok(
      String(unconfRes.body?.message || '').toLowerCase().includes('not configured'),
      'Expected clear unconfigured SMTP message',
    );
    console.log('PASS OTP-15: Missing SMTP config returns clear 503 error (never fakes delivery)');

    // 16. Endpoint rate limiting triggers 429 Too Many Requests on rapid resend bursts
    let gotRateLimited = false;
    for (let i = 0; i < 8; i++) {
      const r = await postJson(BASE_URL, '/auth/resend-otp', {
        email: 'nonexistent.ratelimit@webwatch.dev',
      });
      if (r.status === 429) {
        gotRateLimited = true;
        break;
      }
    }
    assert.equal(gotRateLimited, true, 'Expected ThrottlerGuard 429 on /auth/resend-otp burst');
    console.log('PASS OTP-16: ThrottlerGuard rate limiting triggers 429 on rapid OTP bursts');

    // 17. Production cookie attributes: HttpOnly, Secure, SameSite=None, Path=/ on login AND logout
    const prodPort = 3107;
    const prodUrl = `http://127.0.0.1:${prodPort}`;
    const prodServer = spawn('node', ['dist/main'], {
      cwd: BACKEND_DIR,
      env: {
        ...process.env,
        PORT: String(prodPort),
        NODE_ENV: 'production',
        COOKIE_SAME_SITE: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(prodUrl);
      const prodLogin = await postJson(prodUrl, '/auth/login', {
        email: TEST_EMAILS[0],
        password: 'Password123!',
      });
      assert.equal(prodLogin.status, 200);
      const loginSetCookie = (prodLogin.res.headers.get('set-cookie') || '').toLowerCase();
      assert.ok(loginSetCookie.includes('webwatch_token='), 'Expected webwatch_token cookie');
      assert.ok(loginSetCookie.includes('httponly'), 'Expected HttpOnly in production');
      assert.ok(loginSetCookie.includes('secure'), 'Expected Secure in production');
      assert.ok(loginSetCookie.includes('samesite=none'), 'Expected SameSite=None in production');
      assert.ok(loginSetCookie.includes('path=/'), 'Expected Path=/ in production');

      const prodLogout = await postJson(prodUrl, '/auth/logout', {});
      assert.equal(prodLogout.status, 200);
      const logoutSetCookie = (prodLogout.res.headers.get('set-cookie') || '').toLowerCase();
      assert.ok(logoutSetCookie.includes('webwatch_token=;'), 'Expected cleared webwatch_token');
      assert.ok(logoutSetCookie.includes('httponly'), 'Expected HttpOnly on logout clear');
      assert.ok(logoutSetCookie.includes('secure'), 'Expected Secure on logout clear');
      assert.ok(logoutSetCookie.includes('samesite=none'), 'Expected SameSite=None on logout clear');
      assert.ok(logoutSetCookie.includes('path=/'), 'Expected Path=/ on logout clear');
      console.log('PASS OTP-17: Production login & logout cookies emit HttpOnly; Secure; SameSite=None; Path=/');
    } finally {
      prodServer.kill();
    }

    console.log('ALL_AUTH_AND_OTP_TESTS_PASSED');
  } finally {
    server.kill();
    if (unconfiguredServer) unconfiguredServer.kill();
    await smtp.close();
    await runDbQuery('DELETE FROM users WHERE email = ANY($1)', [TEST_EMAILS]).catch(() => {});
  }
}

runTests().catch((err) => {
  console.error('AUTH/OTP TEST FAILED:', err);
  process.exit(1);
});
