const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ROLES = require('../utils/roles');
const controller = require('../controllers/housekeeping.controller');
const {
  listRoomsSchema,
  updateRoomStatusSchema,
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
} = require('../models/housekeeping.schema');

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

