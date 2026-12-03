const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ROLES = require('../utils/roles');
const controller = require('../controllers/administration.controller');
const {
  idParamSchema,
  createUserSchema,
  updateUserSchema,
  listUsersSchema,
  updatePriceSchema,
  reportQuerySchema,
} = require('../models/administration.schema');

router.use(auth, authorize(ROLES.GERENTE));

router.get('/roles', controller.listRoles);

router.get('/users', validate(listUsersSchema), controller.listUsers);
router.post('/users', validate(createUserSchema), controller.createUser);
router.patch('/users/:id', validate(updateUserSchema), controller.updateUser);
router.delete('/users/:id', validate(idParamSchema), controller.deleteUser);

router.patch(
  '/rooms/:id/price',
  validate(updatePriceSchema),
  controller.updateRoomPrice
);

router.get(
  '/reports/revenue',
  validate(reportQuerySchema),
  controller.getRevenue
);
router.get(
  '/reports/revenue/by-department',
  validate(reportQuerySchema),
  controller.getRevenueByDepartment
);

module.exports = router;
