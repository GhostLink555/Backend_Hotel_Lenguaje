const router = require('express').Router();
const auth = require('../../middlewares/auth');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const ROLES = require('../../utils/roles');
const controller = require('./administration.controller');
const {
  idParamSchema,
  createUserSchema,
  updateUserSchema,
  listUsersSchema,
  updatePriceSchema,
  reportQuerySchema,
} = require('./administration.schema');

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
