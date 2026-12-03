const AppError = require('../utils/AppError');
const {
  comparePassword,
  hashPassword,
  generateResetToken,
  hashResetToken,
  generateAlphanumericPassword,
} = require('../utils/password');
const { signAccessToken } = require('../utils/jwt');
const {
  sendPasswordResetConfirmationEmail,
  sendTemporaryPasswordEmail,
} = require('../utils/mailer');
const userModel = require('../models/userModel');

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const GENERIC_RESET_REQUEST_MESSAGE =
  'Si el correo electrónico está registrado en nuestro sistema, recibirás un enlace para confirmar el restablecimiento de tu contraseña.';

/**
 * Authenticates a staff user with email and password against Neon PostgreSQL.
 * @param {{ email?: string, password?: string }} credentials
 * @returns {Promise<{ token: string, user: object }>}
 */
async function login({ email, password }) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    throw new AppError('Email and password are required.', 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await userModel.findByEmailWithRole(normalizedEmail);

  if (!user) {
    throw new AppError('Invalid email or password.', 401);
  }

  const isValidPassword = await comparePassword(password, user.password_hash);
  if (!isValidPassword) {
    throw new AppError('Invalid email or password.', 401);
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError('User account is not active.', 403);
  }

  const updatedUser = await userModel.updateLastLogin(user.id);

  const token = signAccessToken({
    sub: updatedUser.id,
    email: updatedUser.email,
    roleId: updatedUser.role_id,
    role: updatedUser.roles ? updatedUser.roles.name : null,
  });

  return {
    token,
    user: userModel.sanitizeUser(updatedUser),
  };
}

/**
 * Retrieves the active authenticated user's public profile.
 * @param {number} userId - User ID from verified JWT.
 * @returns {Promise<object>}
 */
async function getProfile(userId) {
  const user = await userModel.findPublicById(userId);
  if (!user) {
    throw new AppError('User not found.', 404);
  }
  if (user.status !== 'ACTIVE') {
    throw new AppError('User account is not active.', 403);
  }
  return userModel.sanitizeUser(user);
}

/**
 * Initiates password recovery by sending a confirmation link to active users.
 * Returns a generic message even if the email does not exist to prevent account enumeration.
 * @param {string} email - User email address.
 * @param {string} baseUrl - Public base URL for the confirmation endpoint.
 * @returns {Promise<{ message: string }>}
 */
async function requestPasswordReset(email, baseUrl) {
  if (typeof email !== 'string' || !email.trim()) {
    throw new AppError('El correo electrónico es obligatorio.', 400);
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await userModel.findUserByEmail(normalizedEmail);

  if (!user) {
    return { message: GENERIC_RESET_REQUEST_MESSAGE };
  }

  const plainToken = generateResetToken();
  const hashedToken = hashResetToken(plainToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await userModel.savePasswordResetToken(user.id, hashedToken, expiresAt);

  const cleanBaseUrl = String(baseUrl || '').replace(/\/+$/, '');
  const confirmationUrl = `${cleanBaseUrl}/api/auth/confirm-password-reset?token=${encodeURIComponent(plainToken)}`;
  const fullName = `${user.first_name} ${user.last_name}`.trim();

  await sendPasswordResetConfirmationEmail(user.email, fullName || user.first_name, confirmationUrl);

  return { message: GENERIC_RESET_REQUEST_MESSAGE };
}

/**
 * Confirms a password reset token, generates a temporary alphanumeric password,
 * updates the user's password hash, clears the token, and emails the temporary password.
 * @param {string} plainToken - Plain confirmation token from the email link.
 * @returns {Promise<{ message: string }>}
 */
async function confirmPasswordReset(plainToken) {
  if (typeof plainToken !== 'string' || !plainToken.trim()) {
    throw new AppError('El token de confirmación es obligatorio.', 400);
  }

  const hashedToken = hashResetToken(plainToken.trim());
  const user = await userModel.findUserByValidResetToken(hashedToken);

  if (!user) {
    throw new AppError('El enlace de confirmación es inválido o ha expirado.', 400);
  }

  const temporaryPassword = generateAlphanumericPassword(10);
  const hashedNewPassword = await hashPassword(temporaryPassword);

  await userModel.updatePasswordAndClearResetToken(user.id, hashedNewPassword);

  const fullName = `${user.first_name} ${user.last_name}`.trim();
  await sendTemporaryPasswordEmail(user.email, fullName || user.first_name, temporaryPassword);

  return {
    message: 'Contraseña restablecida correctamente. Revisa tu correo para obtener tu nueva contraseña temporal.',
  };
}

module.exports = {
  login,
  getProfile,
  requestPasswordReset,
  confirmPasswordReset,
};
