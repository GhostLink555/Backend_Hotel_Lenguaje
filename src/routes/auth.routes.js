const router = require('express').Router();
const { authLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');
const controller = require('../controllers/administration.controller');
const { loginSchema } = require('../models/administration.schema');

router.post('/login', authLimiter, validate(loginSchema), controller.login);

module.exports = router;
