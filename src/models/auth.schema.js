const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Validates POST /api/auth/forgot-password payload.
 * @param {import('express').Request} req
 * @returns {{ errors: string[], data: { email: string } }}
 */
function forgotPasswordSchema(req) {
  const rawEmail = req.body && req.body.email;
  if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
    return { errors: ['El correo electrónico es obligatorio.'] };
  }

  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email) || email.length > 40) {
    return { errors: ['El formato del correo electrónico no es válido.'] };
  }

  return { errors: [], data: { email } };
}

/**
 * Validates GET or POST /api/auth/confirm-password-reset token input.
 * @param {import('express').Request} req
 * @returns {{ errors: string[], data: { token: string } }}
 */
function confirmPasswordResetSchema(req) {
  const rawToken =
    (req.query && req.query.token) || (req.body && req.body.token);

  if (typeof rawToken !== 'string' || !rawToken.trim()) {
    return { errors: ['El token de confirmación es obligatorio.'] };
  }

  return { errors: [], data: { token: rawToken.trim() } };
}

module.exports = {
  forgotPasswordSchema,
  confirmPasswordResetSchema,
};
