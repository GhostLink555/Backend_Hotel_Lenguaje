const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/foodbeverage.service');

exports.listMenu = asyncHandler(async (req, res) => {
  const { data, cacheStatus, ttlRemaining } = await service.listMenu(
    req.validated.query
  );
  res.set('X-Cache', cacheStatus);
  res.set('X-Cache-TTL', String(ttlRemaining));
  return success(res, data);
});

exports.createMenuItem = asyncHandler(async (req, res) => {
  const item = await service.createMenuItem(req.body);
  return created(res, item);
});

exports.updateMenuItem = asyncHandler(async (req, res) => {
  const item = await service.updateMenuItem(req.params.id, req.body);
  return success(res, item);
});

exports.listOrders = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listOrders(req.validated.query);
  return success(res, items, 200, meta);
});

exports.createOrder = asyncHandler(async (req, res) => {
  const order = await service.createOrder(req.body, req.user);
  return created(res, order);
});

exports.updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await service.updateOrderStatus(
    req.params.id,
    req.body.status,
    req.user
  );
  return success(res, order);
});

