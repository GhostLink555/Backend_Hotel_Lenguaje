const router = require('express').Router();
const auth = require('../../middlewares/auth');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { authLimiter, guestLimiter } = require('../../middlewares/rateLimiter');
const { paginationQuerySchema } = require('../../utils/pagination');
const ROLES = require('../../utils/roles');
const controller = require('./guests.controller');
const {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  createReservationSchema,
  createRequestSchema,
} = require('./guests.schema');

// Registro y login público con rate limiters estrictos
router.post('/register', guestLimiter, validate(registerSchema), controller.register);
router.post('/login', authLimiter, validate(loginSchema), controller.login);

// Rutas autenticadas exclusivas para huéspedes (aisladas por client_id del JWT)
router.use(auth, authorize(ROLES.HUESPED));

router.get('/me', controller.getMe);
router.patch('/me', validate(updateProfileSchema), controller.updateMe);
router.post(
  '/reservations',
  validate(createReservationSchema),
  controller.createReservation
);
router.get(
  '/reservations/me',
  validate(paginationQuerySchema),
  controller.getMyReservations
);
router.post(
  '/requests',
  validate(createRequestSchema),
  controller.createRequest
);

module.exports = router;

