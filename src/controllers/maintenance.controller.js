const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/maintenance.service');

exports.listTasks = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listTasks(req.validated.query);
  return success(res, items, 200, meta);
});

exports.createTask = asyncHandler(async (req, res) => {
  const task = await service.createTask(req.body, req.user);
  return created(res, task);
});

exports.updateTaskStatus = asyncHandler(async (req, res) => {
  const task = await service.updateTaskStatus(req.params.id, req.body);
  return success(res, task);
});

