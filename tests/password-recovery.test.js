const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');

require('dotenv').config();

// Ensure SMTP env vars exist in memory for mailer tests even if .env leaves credentials blank
process.env.SMTP_HOST = process.env.SMTP_HOST || 'smtp.example.com';
process.env.SMTP_PORT = process.env.SMTP_PORT || '587';
process.env.SMTP_USER = process.env.SMTP_USER || 'test-mailer@example.com';
process.env.SMTP_PASS = process.env.SMTP_PASS || 'test-smtp-password';
process.env.SMTP_FROM = process.env.SMTP_FROM || 'Hotel Sistema <test-mailer@example.com>';

const sentEmails = [];
nodemailer.createTransport = () => ({
  async sendMail(mailOptions) {
    sentEmails.push(mailOptions);
    return { messageId: `mock-${sentEmails.length}` };
  },
});

const { app } = require('../index');
const prisma = require('../src/config/prisma');
const { pool } = require('../src/config/db');
const { hashPassword, hashResetToken } = require('../src/utils/password');
const { passwordResetLimiter } = require('../src/middleware/rateLimiter');

describe('Password Recovery Flow', () => {
  let server;
  let baseUrl;
  let testUserId;
  const testEmail = `recovery_${Date.now()}@hotel.com`;
  const initialPassword = 'InitialPass9!';

  before(async () => {
    const adminRole = await prisma.roles.findFirst({ orderBy: { id: 'asc' } });
    assert.ok(adminRole, 'At least one role must exist in Neon before running tests');

    const passwordHash = await hashPassword(initialPassword);
    const created = await prisma.users.create({
      data: {
        first_name: 'Recovery',
        last_name: 'Tester',
        email: testEmail,
        password_hash: passwordHash,
        role_id: adminRole.id,
        status: 'ACTIVE',
      },
    });
    testUserId = created.id;

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (testUserId) {
      await prisma.users.deleteMany({ where: { id: testUserId } }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await prisma.$disconnect();
    await pool.end();
  });

  it('rejects invalid email and avoids enumerating unknown emails on POST /api/auth/forgot-password', async () => {
    passwordResetLimiter.reset();
    sentEmails.length = 0;

    const badRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'not-an-email' }),
    });
    assert.equal(badRes.status, 400);

    const unknownRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'nonexistent@hotel.com' }),
    });
    assert.equal(unknownRes.status, 200);
    const unknownJson = await unknownRes.json();
    assert.equal(unknownJson.ok, true);
    assert.equal(sentEmails.length, 0);
  });

  it('rejects missing, invalid, and expired tokens with 400', async () => {
    passwordResetLimiter.reset();

    const missingRes = await fetch(`${baseUrl}/api/auth/confirm-password-reset`);
    assert.equal(missingRes.status, 400);

    const invalidRes = await fetch(
      `${baseUrl}/api/auth/confirm-password-reset?token=invalid_token_123`
    );
    assert.equal(invalidRes.status, 400);
    const invalidJson = await invalidRes.json();
    assert.match(invalidJson.error, /inválido o ha expirado/i);

    const expiredPlainToken = 'expired-token-sample-0001';
    await prisma.users.update({
      where: { id: testUserId },
      data: {
        reset_token: hashResetToken(expiredPlainToken),
        reset_token_expires: new Date(Date.now() - 60 * 1000),
      },
    });

    const expiredRes = await fetch(`${baseUrl}/api/auth/confirm-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: expiredPlainToken }),
    });
    assert.equal(expiredRes.status, 400);
  });

  it('completes full password reset flow via email link and allows login with temporary password', async () => {
    passwordResetLimiter.reset();
    sentEmails.length = 0;

    // 1. Request password recovery
    const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail }),
    });
    assert.equal(forgotRes.status, 200);
    assert.equal(sentEmails.length, 1);

    const confirmationEmail = sentEmails[0];
    assert.equal(confirmationEmail.to, testEmail);
    const urlMatch = confirmationEmail.text.match(
      /https?:\/\/[^\s]+\/api\/auth\/confirm-password-reset\?token=([0-9a-f]+)/i
    );
    assert.ok(urlMatch, 'Confirmation email must contain reset link with token');
    const plainToken = urlMatch[1];

    // Confirm hashed token is stored in DB (not plain token)
    const userAfterRequest = await prisma.users.findUnique({ where: { id: testUserId } });
    assert.equal(userAfterRequest.reset_token, hashResetToken(plainToken));
    assert.ok(userAfterRequest.reset_token_expires > new Date());

    // 2. Confirm password reset via GET link
    const confirmRes = await fetch(
      `${baseUrl}/api/auth/confirm-password-reset?token=${encodeURIComponent(plainToken)}`
    );
    assert.equal(confirmRes.status, 200);
    assert.equal(sentEmails.length, 2);

    const tempPwdEmail = sentEmails[1];
    assert.equal(tempPwdEmail.to, testEmail);
    const pwdMatch = tempPwdEmail.text.match(/contraseña temporal es:\s*([A-Za-z0-9]+)/i);
    assert.ok(pwdMatch, 'Second email must contain generated alphanumeric password');
    const temporaryPassword = pwdMatch[1];
    assert.equal(temporaryPassword.length, 10);

    // 3. Verify token is cleared in DB and cannot be reused
    const userAfterConfirm = await prisma.users.findUnique({ where: { id: testUserId } });
    assert.equal(userAfterConfirm.reset_token, null);
    assert.equal(userAfterConfirm.reset_token_expires, null);

    const reuseRes = await fetch(`${baseUrl}/api/auth/confirm-password-reset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: plainToken }),
    });
    assert.equal(reuseRes.status, 400);

    // 4. Verify login works with the temporary password and rejects old password
    const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: initialPassword }),
    });
    assert.equal(oldLoginRes.status, 401);

    const newLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testEmail, password: temporaryPassword }),
    });
    assert.equal(newLoginRes.status, 200);
    const newLoginJson = await newLoginRes.json();
    assert.equal(newLoginJson.ok, true);
    assert.ok(newLoginJson.token);
  });
});
