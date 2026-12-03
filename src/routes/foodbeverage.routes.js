const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ROLES = require('../utils/roles');
const controller = require('../controllers/foodbeverage.controller');
const {
  listMenuSchema,
  createMenuItemSchema,
  updateMenuItemSchema,
  listOrdersSchema,
  createOrderSchema,
  updateOrderStatusSchema,
} = require('../models/foodbeverage.schema');

// Menú público para consulta; gestión solo GERENTE / MESERO
router.get('/menu', validate(listMenuSchema), controller.listMenu);
router.post(
  '/menu',
  auth,
  authorize(ROLES.GERENTE, ROLES.MESERO),
  validate(createMenuItemSchema),
  controller.createMenuItem
);
router.patch(
  '/menu/:id',
  auth,
  authorize(ROLES.GERENTE, ROLES.MESERO),
  validate(updateMenuItemSchema),
  controller.updateMenuItem
);

// Pedidos de Room Service
router.get(
  '/orders',
  auth,
  authorize(ROLES.GERENTE, ROLES.MESERO),
  validate(listOrdersSchema),
  controller.listOrders
);
router.post(
  '/orders',
  auth,
  authorize(ROLES.GERENTE, ROLES.MESERO),
  validate(createOrderSchema),
  controller.createOrder
);
router.patch(
  '/orders/:id/status',
  auth,
  authorize(ROLES.GERENTE, ROLES.MESERO),
  validate(updateOrderStatusSchema),
  controller.updateOrderStatus
);

module.exports = router;

