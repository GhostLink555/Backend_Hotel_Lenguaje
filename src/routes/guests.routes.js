const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const { authLimiter, guestLimiter } = require('../middleware/rateLimiter');
const { paginationQuerySchema } = require('../utils/pagination');
const ROLES = require('../utils/roles');
const controller = require('../controllers/guests.controller');
const {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  createReservationSchema,
  createRequestSchema,
} = require('../models/guests.schema');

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

