const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { passwordResetLimiter } = require('../middleware/rateLimiter');
const {
  forgotPasswordSchema,
  confirmPasswordResetSchema,
} = require('../models/auth.schema');

const router = express.Router();

router.post('/login', authController.login);
router.get('/me', authenticate, authController.me);
router.post(
  '/forgot-password',
  passwordResetLimiter,
  validate(forgotPasswordSchema),
  authController.forgotPassword
);
router.get(
  '/confirm-password-reset',
  passwordResetLimiter,
  validate(confirmPasswordResetSchema),
  authController.confirmPasswordReset
);
router.post(
  '/confirm-password-reset',
  passwordResetLimiter,
  validate(confirmPasswordResetSchema),
  authController.confirmPasswordReset
);

module.exports = router;
