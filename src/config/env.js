require('dotenv').config();

const REQUIRED_SMTP_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM'];

/**
 * Parses and validates a TCP port number from an environment variable.
 * @param {string|undefined} rawValue - Raw environment string.
 * @param {string} varName - Variable name for error context.
 * @returns {number} Valid port integer.
 */
function parsePort(rawValue, varName) {
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`${varName} must be a valid port number (1-65535).`);
  }
  return parsed;
}

/**
 * Validates and returns the SMTP configuration required by Nodemailer.
 * @returns {{ host: string, port: number, user: string, pass: string, from: string }}
 */
function getSmtpConfig() {
  const missing = REQUIRED_SMTP_KEYS.filter(
    (key) => !process.env[key] || !String(process.env[key]).trim()
  );

  if (missing.length > 0) {
    throw new Error(`Missing required SMTP environment variables: ${missing.join(', ')}`);
  }

  return {
    host: process.env.SMTP_HOST.trim(),
    port: parsePort(process.env.SMTP_PORT, 'SMTP_PORT'),
    user: process.env.SMTP_USER.trim(),
    pass: process.env.SMTP_PASS,
    from: process.env.SMTP_FROM.trim(),
  };
}

module.exports = {
  port: process.env.PORT ? parsePort(process.env.PORT, 'PORT') : 3000,
  databaseUrl: process.env.DATABASE_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || '',
  },
  getSmtpConfig,
};
