const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ROLES = require('../utils/roles');
const controller = require('../controllers/frontdesk.controller');
const {
  idParamSchema,
  listClientsSchema,
  createClientSchema,
  updateClientSchema,
  availableRoomsSchema,
  createReservationSchema,
  createChargeSchema,
  createPaymentSchema,
} = require('../models/frontdesk.schema');

router.use(auth, authorize(ROLES.GERENTE, ROLES.RECEPCIONISTA));

// Clientes (Huéspedes)
router.get('/clients', validate(listClientsSchema), controller.listClients);
router.post('/clients', validate(createClientSchema), controller.createClient);
router.patch('/clients/:id', validate(updateClientSchema), controller.updateClient);

// Disponibilidad de habitaciones
router.get('/rooms/available', validate(availableRoomsSchema), controller.getAvailableRooms);

// Reservas y ciclo de estadía
router.post('/reservations', validate(createReservationSchema), controller.createReservation);
router.patch('/reservations/:id/confirm', validate(idParamSchema), controller.confirmReservation);
router.patch('/reservations/:id/cancel', validate(idParamSchema), controller.cancelReservation);
router.patch('/reservations/:id/checkin', validate(idParamSchema), controller.checkIn);
router.patch('/reservations/:id/checkout', validate(idParamSchema), controller.checkOut);
router.get('/reservations/:id/folio', validate(idParamSchema), controller.getFolio);

// Cargos y pagos
router.post('/charges', validate(createChargeSchema), controller.addCharge);
router.post('/payments', validate(createPaymentSchema), controller.addPayment);
router.patch('/payments/:id/refund', validate(idParamSchema), controller.refundPayment);

module.exports = router;

