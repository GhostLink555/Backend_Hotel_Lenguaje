const prisma = require('../config/prisma');

const PUBLIC_USER_SELECT = {
  id: true,
  first_name: true,
  last_name: true,
  email: true,
  phone: true,
  role_id: true,
  shift: true,
  status: true,
  last_login: true,
  created_at: true,
  updated_at: true,
  roles: {
    select: {
      id: true,
      name: true,
      description: true,
    },
  },
};

/**
 * Finds a user by email including role details and password_hash (for auth).
 * @param {string} email - Normalized user email.
 */
async function findByEmailWithRole(email) {
  return prisma.users.findUnique({
    where: { email },
    include: {
      roles: {
        select: {
          id: true,
          name: true,
          description: true,
        },
      },
    },
  });
}

/**
 * Finds a user by ID excluding sensitive fields such as password_hash.
 * @param {number} id - User primary key.
 */
async function findPublicById(id) {
  return prisma.users.findUnique({
    where: { id },
    select: PUBLIC_USER_SELECT,
  });
}

/**
 * Updates the user's last_login timestamp to the current time.
 * @param {number} id - User primary key.
 */
async function updateLastLogin(id) {
  return prisma.users.update({
    where: { id },
    data: { last_login: new Date() },
    select: PUBLIC_USER_SELECT,
  });
}

/**
 * Finds an active user by email for password recovery flows.
 * @param {string} email - Normalized user email.
 */
async function findUserByEmail(email) {
  return prisma.users.findFirst({
    where: {
      email,
      status: 'ACTIVE',
    },
    select: {
      id: true,
      first_name: true,
      last_name: true,
      email: true,
      status: true,
    },
  });
}

/**
 * Stores a hashed password reset token and expiration timestamp on the user record.
 * @param {number} userId - User primary key.
 * @param {string} hashedToken - SHA-256 hex digest of reset token.
 * @param {Date} expiresAt - Expiration date/time.
 */
async function savePasswordResetToken(userId, hashedToken, expiresAt) {
  return prisma.users.update({
    where: { id: userId },
    data: {
      reset_token: hashedToken,
      reset_token_expires: expiresAt,
    },
    select: { id: true },
  });
}

/**
 * Finds an active user matching a non-expired SHA-256 reset token.
 * @param {string} hashedToken - SHA-256 hex digest of reset token.
 */
async function findUserByValidResetToken(hashedToken) {
  return prisma.users.findFirst({
    where: {
      reset_token: hashedToken,
      reset_token_expires: { gt: new Date() },
      status: 'ACTIVE',
    },
    select: {
      id: true,
      first_name: true,
      last_name: true,
      email: true,
      status: true,
    },
  });
}

/**
 * Updates the user's password_hash and clears any pending reset token fields.
 * @param {number} userId - User primary key.
 * @param {string} hashedNewPassword - Bcrypt hash of the new password.
 */
async function updatePasswordAndClearResetToken(userId, hashedNewPassword) {
  return prisma.users.update({
    where: { id: userId },
    data: {
      password_hash: hashedNewPassword,
      reset_token: null,
      reset_token_expires: null,
    },
    select: PUBLIC_USER_SELECT,
  });
}

/**
 * Formats a user database record for safe API responses (never includes password_hash).
 * @param {object} user - User record with roles relation.
 */
function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash: _ignored, roles, ...safeFields } = user;
  return {
    ...safeFields,
    role: roles ? roles.name : null,
    roleDetails: roles || null,
  };
}

module.exports = {
  PUBLIC_USER_SELECT,
  findByEmailWithRole,
  findPublicById,
  updateLastLogin,
  findUserByEmail,
  savePasswordResetToken,
  findUserByValidResetToken,
  updatePasswordAndClearResetToken,
  sanitizeUser,
};
