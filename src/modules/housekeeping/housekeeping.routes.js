const router = require('express').Router();
const auth = require('../../middlewares/auth');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const ROLES = require('../../utils/roles');
const controller = require('./housekeeping.controller');
const {
  listRoomsSchema,
  updateRoomStatusSchema,
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
} = require('./housekeeping.schema');

router.use(
  auth,
  authorize(ROLES.GERENTE, ROLES.RECEPCIONISTA, ROLES.CAMARERA)
);

router.get('/rooms', validate(listRoomsSchema), controller.listRooms);
router.patch(
  '/rooms/:id/status',
  validate(updateRoomStatusSchema),
  controller.updateRoomStatus
);

router.get('/tasks', validate(listTasksSchema), controller.listTasks);
router.post(
  '/tasks',
  authorize(ROLES.GERENTE, ROLES.RECEPCIONISTA),
  validate(createTaskSchema),
  controller.createTask
);
router.patch(
  '/tasks/:id/status',
  validate(updateTaskStatusSchema),
  controller.updateTaskStatus
);

module.exports = router;

