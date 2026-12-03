const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/guests.service');

exports.register = asyncHandler(async (req, res) => {
  const result = await service.register(req.body);
  return created(res, result);
});

exports.login = asyncHandler(async (req, res) => {
  const result = await service.login(req.body);
  return success(res, result);
});

exports.getMe = asyncHandler(async (req, res) => {
  const profile = await service.getMe(req.user);
  return success(res, profile);
});

exports.updateMe = asyncHandler(async (req, res) => {
  const profile = await service.updateMe(req.user, req.body);
  return success(res, profile);
});

exports.createReservation = asyncHandler(async (req, res) => {
  const reservation = await service.createReservation(req.user, req.body);
  return created(res, reservation);
});

exports.getMyReservations = asyncHandler(async (req, res) => {
  const { items, meta } = await service.getMyReservations(
    req.user,
    req.validated.query
  );
  return success(res, items, 200, meta);
});

exports.createRequest = asyncHandler(async (req, res) => {
  const request = await service.createRequest(req.user, req.body);
  return created(res, request);
});

