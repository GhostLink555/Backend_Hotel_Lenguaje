const asyncHandler = require('../utils/asyncHandler');
const { success, created, noContent } = require('../utils/apiResponse');
const service = require('../services/administration.service');

exports.login = asyncHandler(async (req, res) => {
  const result = await service.login(req.body);
  return success(res, result);
});

exports.listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listUsers(req.validated.query);
  return success(res, items, 200, meta);
});

exports.createUser = asyncHandler(async (req, res) => {
  const user = await service.createUser(req.body);
  return created(res, user);
});

exports.updateUser = asyncHandler(async (req, res) => {
  const user = await service.updateUser(
    req.params.id,
    req.body,
    req.user
  );
  return success(res, user);
});

exports.deleteUser = asyncHandler(async (req, res) => {
  await service.deleteUser(req.params.id, req.user);
  return noContent(res);
});

exports.listRoles = asyncHandler(async (_req, res) => {
  const { data, cacheStatus, ttlRemaining } = await service.listRoles();
  res.set('X-Cache', cacheStatus);
  res.set('X-Cache-TTL', String(ttlRemaining));
  return success(res, data);
});

exports.updateRoomPrice = asyncHandler(async (req, res) => {
  const room = await service.updateRoomPrice(
    req.params.id,
    req.body.base_price
  );
  return success(res, room);
});

exports.getRevenue = asyncHandler(async (req, res) => {
  const { data, cacheStatus, ttlRemaining } = await service.getRevenue(
    req.validated.query
  );
  res.set('X-Cache', cacheStatus);
  res.set('X-Cache-TTL', String(ttlRemaining));
  return success(res, data);
});

exports.getRevenueByDepartment = asyncHandler(async (req, res) => {
  const { data, cacheStatus, ttlRemaining } =
    await service.getRevenueByDepartment(req.validated.query);
  res.set('X-Cache', cacheStatus);
  res.set('X-Cache-TTL', String(ttlRemaining));
  return success(res, data);
});
