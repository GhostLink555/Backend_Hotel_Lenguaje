const router = require('express').Router();
const { authLimiter } = require('../../middlewares/rateLimiter');
const validate = require('../../middlewares/validate');
const controller = require('./administration.controller');
const { loginSchema } = require('./administration.schema');

router.post('/login', authLimiter, validate(loginSchema), controller.login);

module.exports = router;
