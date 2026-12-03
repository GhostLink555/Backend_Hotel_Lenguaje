const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/housekeeping.service');

exports.listRooms = asyncHandler(async (req, res) => {
  const rooms = await service.listRooms(req.validated.query);
  return success(res, rooms);
});

exports.updateRoomStatus = asyncHandler(async (req, res) => {
  const room = await service.updateRoomStatus(
    req.params.id,
    req.body.housekeeping_status,
    req.user
  );
  return success(res, room);
});

exports.listTasks = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listTasks(req.validated.query);
  return success(res, items, 200, meta);
});

exports.createTask = asyncHandler(async (req, res) => {
  const task = await service.createTask(req.body, req.user);
  return created(res, task);
});

exports.updateTaskStatus = asyncHandler(async (req, res) => {
  const task = await service.updateTaskStatus(req.params.id, req.body, req.user);
  return success(res, task);
});

