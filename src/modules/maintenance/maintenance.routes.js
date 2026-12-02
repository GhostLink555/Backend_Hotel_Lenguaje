const router = require('express').Router();
const auth = require('../../middlewares/auth');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const ROLES = require('../../utils/roles');
const controller = require('./maintenance.controller');
const {
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
} = require('./maintenance.schema');

router.use(auth);

router.get(
  '/tasks',
  authorize(ROLES.GERENTE, ROLES.TECNICO, ROLES.RECEPCIONISTA),
  validate(listTasksSchema),
  controller.listTasks
);

router.post(
  '/tasks',
  authorize(ROLES.GERENTE, ROLES.TECNICO, ROLES.RECEPCIONISTA),
  validate(createTaskSchema),
  controller.createTask
);

router.patch(
  '/tasks/:id/status',
  authorize(ROLES.GERENTE, ROLES.TECNICO),
  validate(updateTaskStatusSchema),
  controller.updateTaskStatus
);

module.exports = router;

