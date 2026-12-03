const router = require('express').Router();
const auth = require('../middleware/auth');
const authorize = require('../middleware/authorize');
const validate = require('../middleware/validate');
const ROLES = require('../utils/roles');
const controller = require('../controllers/maintenance.controller');
const {
  listTasksSchema,
  createTaskSchema,
  updateTaskStatusSchema,
} = require('../models/maintenance.schema');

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

