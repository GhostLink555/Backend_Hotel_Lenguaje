const asyncHandler = require('../utils/asyncHandler');
const { success, created } = require('../utils/apiResponse');
const service = require('../services/frontdesk.service');

exports.listClients = asyncHandler(async (req, res) => {
  const { items, meta } = await service.listClients(req.validated.query);
  return success(res, items, 200, meta);
});

exports.createClient = asyncHandler(async (req, res) => {
  const client = await service.createClient(req.body);
  return created(res, client);
});

exports.updateClient = asyncHandler(async (req, res) => {
  const client = await service.updateClient(req.params.id, req.body);
  return success(res, client);
});

exports.getAvailableRooms = asyncHandler(async (req, res) => {
  const rooms = await service.getAvailableRooms(req.validated.query);
  return success(res, rooms);
});

exports.createReservation = asyncHandler(async (req, res) => {
  const reservation = await service.createReservation(req.body, req.user);
  return created(res, reservation);
});

exports.confirmReservation = asyncHandler(async (req, res) => {
  const reservation = await service.confirmReservation(req.params.id, req.user);
  return success(res, reservation);
});

exports.cancelReservation = asyncHandler(async (req, res) => {
  const reservation = await service.cancelReservation(req.params.id, req.user);
  return success(res, reservation);
});

exports.checkIn = asyncHandler(async (req, res) => {
  const reservation = await service.checkIn(req.params.id, req.user);
  return success(res, reservation);
});

exports.checkOut = asyncHandler(async (req, res) => {
  const reservation = await service.checkOut(req.params.id, req.user);
  return success(res, reservation);
});

exports.addCharge = asyncHandler(async (req, res) => {
  const result = await service.addCharge(req.body, req.user);
  return created(res, result);
});

exports.addPayment = asyncHandler(async (req, res) => {
  const result = await service.addPayment(req.body, req.user);
  return created(res, result);
});

exports.refundPayment = asyncHandler(async (req, res) => {
  const result = await service.refundPayment(req.params.id);
  return success(res, result);
});

exports.getFolio = asyncHandler(async (req, res) => {
  const folio = await service.getFolio(req.params.id);
  return success(res, folio);
});

