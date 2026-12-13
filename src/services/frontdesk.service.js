const crypto = require('crypto');
const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { calcularSaldo } = require('../utils/folio');
const {
  buildPagination,
  buildPaginationMeta,
} = require('../utils/pagination');
const { CACHE_PREFIX, invalidateByPrefix } = require('../utils/cache');
const repo = require('../models/frontdesk.repository');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const generateReservationCode = () => {
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `RES-${stamp}-${random}`;
};

const formatFolioPublic = ({ totalCargos, totalPagos, saldo }) => ({
  totalCargos,
  totalPagos,
  saldo,
});

const assertRoomBookable = (room) => {
  if (room.occupancy_status === 'MAINTENANCE') {
    throw new AppError(
      'La habitación está en mantenimiento',
      409,
      'ROOM_IN_MAINTENANCE'
    );
  }
};

const assertRoomReadyForCheckin = (room) => {
  if (room.occupancy_status !== 'FREE') {
    throw new AppError('La habitación no está libre', 409, 'ROOM_NOT_FREE');
  }
  if (!['CLEAN', 'INSPECTED'].includes(room.housekeeping_status)) {
    throw new AppError(
      'La habitación no ha sido limpiada e inspeccionada',
      409,
      'ROOM_NOT_CLEAN'
    );
  }
};

exports.listClients = async (filters = {}) => {
  const pag = buildPagination(filters);
  const [items, total] = await repo.listClients({
    search: filters.search,
    skip: pag.skip,
    take: pag.take,
  });
  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.createClient = (data) => repo.createClient(data);

exports.updateClient = async (id, data) => {
  const client = await repo.findClientById(id);
  if (!client) {
    throw new AppError('Huésped no encontrado', 404, 'CLIENT_NOT_FOUND');
  }
  return repo.updateClient(id, data);
};

exports.getAvailableRooms = async ({ from, to, capacity }) => {
  const rooms = await repo.findAvailableRooms(from, to, capacity);
  return rooms.map((r) => ({ ...r, base_price: Number(r.base_price) }));
};

exports.createReservation = async (data, requester) =>
  prisma.$transaction(async (tx) => {
    const client = await repo.findClientById(data.client_id, tx);
    if (!client) {
      throw new AppError('Huésped no encontrado', 404, 'CLIENT_NOT_FOUND');
    }

    const room = await repo.findRoomById(data.room_id, tx);
    if (!room) {
      throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
    }

    assertRoomBookable(room);

    await repo.cancelExpiredPendingReservations(data.room_id, tx);

    const overlap = await repo.findOverlappingReservation(
      data.room_id,
      data.scheduled_checkin,
      data.scheduled_checkout,
      undefined,
      tx
    );
    if (overlap) {
      throw new AppError(
        'La habitación ya tiene una reserva activa en ese rango de fechas',
        409,
        'ROOM_NOT_AVAILABLE'
      );
    }

    return repo.createReservation(
      {
        reservation_code: generateReservationCode(),
        client_id: data.client_id,
        room_id: data.room_id,
        attended_by: requester.id,
        nightly_rate_applied: room.base_price,
        scheduled_checkin: data.scheduled_checkin,
        scheduled_checkout: data.scheduled_checkout,
        status: 'CONFIRMED',
        digital_key_code: crypto.randomUUID(),
      },
      tx
    );
  });

exports.confirmReservation = async (id, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(id, tx);
    const reservation = await repo.findReservationById(id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (reservation.status !== 'PENDING') {
      throw new AppError(
        'Solo se pueden confirmar reservas en estado PENDING',
        409,
        'INVALID_RESERVATION_STATUS'
      );
    }

    if (reservation.expires_at && reservation.expires_at <= new Date()) {
      await repo.updateReservation(id, { status: 'CANCELLED' }, tx);
      throw new AppError(
        'La reserva pendiente expiró y fue cancelada',
        409,
        'RESERVATION_EXPIRED'
      );
    }

    assertRoomBookable(reservation.rooms);

    await repo.cancelExpiredPendingReservations(reservation.room_id, tx);

    const overlap = await repo.findOverlappingReservation(
      reservation.room_id,
      reservation.scheduled_checkin,
      reservation.scheduled_checkout,
      id,
      tx
    );
    if (overlap) {
      throw new AppError(
        'La habitación ya tiene otra reserva activa en ese rango de fechas',
        409,
        'ROOM_NOT_AVAILABLE'
      );
    }

    return repo.updateReservation(
      id,
      {
        status: 'CONFIRMED',
        expires_at: null,
        attended_by: requester.id,
        nightly_rate_applied: reservation.rooms.base_price,
        digital_key_code: reservation.digital_key_code || crypto.randomUUID(),
      },
      tx
    );
  });

exports.cancelReservation = async (id, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(id, tx);
    const reservation = await repo.findReservationById(id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (!['PENDING', 'CONFIRMED'].includes(reservation.status)) {
      throw new AppError(
        'Solo se pueden cancelar reservas en estado PENDING o CONFIRMED',
        409,
        'INVALID_RESERVATION_STATUS'
      );
    }

    return repo.updateReservation(
      id,
      {
        status: 'CANCELLED',
        attended_by: requester.id,
      },
      tx
    );
  });

exports.checkIn = async (id, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(id, tx);
    const reservation = await repo.findReservationById(id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (reservation.status !== 'CONFIRMED') {
      throw new AppError(
        'Solo se puede hacer check-in a reservas CONFIRMED',
        409,
        'INVALID_RESERVATION_STATUS'
      );
    }

    assertRoomReadyForCheckin(reservation.rooms);

    const nights = Math.max(
      1,
      Math.ceil(
        (reservation.scheduled_checkout.getTime() -
          reservation.scheduled_checkin.getTime()) /
          MS_PER_DAY
      )
    );
    const roomTotal = new Prisma.Decimal(reservation.nightly_rate_applied)
      .mul(nights)
      .toFixed(2);

    const updatedReservation = await repo.updateReservation(
      id,
      {
        status: 'CHECKED_IN',
        actual_checkin: new Date(),
        attended_by: requester.id,
      },
      tx
    );

    await repo.updateRoom(
      reservation.room_id,
      { occupancy_status: 'OCCUPIED' },
      tx
    );

    await repo.createAccountCharge(
      {
        reservation_id: id,
        registered_by: requester.id,
        concept: `Hospedaje habitación ${reservation.rooms.number} (${nights} noche${nights > 1 ? 's' : ''})`,
        amount: roomTotal,
        module_origin: 'ROOM',
      },
      tx
    );

    return updatedReservation;
  });

const _checkInOrig = exports.checkIn;
exports.checkIn = async (id, requester) => {
  const resv = await _checkInOrig(id, requester);
  await Promise.all([
    invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS),
    invalidateByPrefix(CACHE_PREFIX.REVENUE_DEPT),
  ]);
  return resv;
};

exports.addCharge = async (data, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(data.reservation_id, tx);
    const reservation = await repo.findReservationById(data.reservation_id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (
      reservation.status !== 'CHECKED_IN' ||
      reservation.account_status !== 'OPEN'
    ) {
      throw new AppError(
        'Solo se pueden registrar cargos a reservas CHECKED_IN con cuenta abierta',
        409,
        'RESERVATION_ACCOUNT_CLOSED'
      );
    }

    const charge = await repo.createAccountCharge(
      {
        reservation_id: data.reservation_id,
        registered_by: requester.id,
        concept: data.concept,
        amount: new Prisma.Decimal(data.amount).toFixed(2),
        module_origin: data.module_origin,
      },
      tx
    );

    const folio = formatFolioPublic(
      await calcularSaldo(tx, data.reservation_id)
    );
    return { charge, folio };
  });

const _addChargeOrig = exports.addCharge;
exports.addCharge = async (data, requester) => {
  const result = await _addChargeOrig(data, requester);
  await invalidateByPrefix(CACHE_PREFIX.REVENUE_DEPT);
  return result;
};

exports.addPayment = async (data, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(data.reservation_id, tx);
    const reservation = await repo.findReservationById(data.reservation_id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (
      reservation.status !== 'CHECKED_IN' ||
      reservation.account_status !== 'OPEN'
    ) {
      throw new AppError(
        'Solo se pueden registrar pagos en reservas CHECKED_IN con cuenta abierta',
        409,
        'RESERVATION_ACCOUNT_CLOSED'
      );
    }

    const amountDec = new Prisma.Decimal(data.amount);
    const { saldo, saldoDecimal } = await calcularSaldo(
      tx,
      data.reservation_id
    );

    if (saldoDecimal.lte(0)) {
      throw new AppError(
        'La reserva no tiene saldo pendiente por pagar',
        409,
        'ALREADY_PAID'
      );
    }

    if (amountDec.gt(saldoDecimal)) {
      throw new AppError(
        `El monto del pago ($${amountDec.toFixed(2)}) supera el saldo pendiente ($${saldo})`,
        409,
        'OVERPAYMENT_NOT_ALLOWED'
      );
    }

    const payment = await repo.createPayment(
      {
        reservation_id: data.reservation_id,
        registered_by: requester.id,
        amount: amountDec.toFixed(2),
        payment_method: data.payment_method,
        reference: data.reference,
        status: 'APPLIED',
      },
      tx
    );

    const folio = formatFolioPublic(
      await calcularSaldo(tx, data.reservation_id)
    );
    return { payment, folio };
  });

const _addPaymentOrig = exports.addPayment;
exports.addPayment = async (data, requester) => {
  const result = await _addPaymentOrig(data, requester);
  await invalidateByPrefix(CACHE_PREFIX.REVENUE);
  return result;
};

exports.refundPayment = async (paymentId) =>
  prisma.$transaction(async (tx) => {
    const existing = await repo.findPaymentById(paymentId, tx);
    if (!existing) {
      throw new AppError('Pago no encontrado', 404, 'PAYMENT_NOT_FOUND');
    }

    await repo.lockReservationForUpdate(existing.reservation_id, tx);
    const reservation = await repo.findReservationById(
      existing.reservation_id,
      tx
    );
    if (!reservation || reservation.account_status !== 'OPEN') {
      throw new AppError(
        'Solo se pueden reembolsar pagos de reservas con cuenta abierta',
        409,
        'RESERVATION_ACCOUNT_CLOSED'
      );
    }

    if (existing.status !== 'APPLIED') {
      throw new AppError(
        'Solo se pueden reembolsar pagos en estado APPLIED',
        409,
        'INVALID_PAYMENT_STATUS'
      );
    }

    const payment = await repo.updatePaymentStatus(paymentId, 'REFUNDED', tx);
    const folio = formatFolioPublic(
      await calcularSaldo(tx, existing.reservation_id)
    );
    return { payment, folio };
  });

const _refundPaymentOrig = exports.refundPayment;
exports.refundPayment = async (paymentId) => {
  const result = await _refundPaymentOrig(paymentId);
  await invalidateByPrefix(CACHE_PREFIX.REVENUE);
  return result;
};

exports.getFolio = async (id) => {
  const reservation = await repo.getReservationFolioDetails(id);
  if (!reservation) {
    throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
  }

  const summary = formatFolioPublic(await calcularSaldo(prisma, id));
  return {
    reservation_id: reservation.id,
    reservation_code: reservation.reservation_code,
    status: reservation.status,
    account_status: reservation.account_status,
    client: reservation.clients,
    room: reservation.rooms,
    charges: reservation.account_charges,
    payments: reservation.payments,
    ...summary,
  };
};

exports.checkOut = async (id, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockReservationForUpdate(id, tx);
    const reservation = await repo.findReservationById(id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (reservation.status !== 'CHECKED_IN') {
      throw new AppError(
        'Solo se puede hacer check-out a reservas CHECKED_IN',
        409,
        'INVALID_RESERVATION_STATUS'
      );
    }

    const activeOrders = await repo.countActiveRoomServiceOrders(id, tx);
    if (activeOrders > 0) {
      throw new AppError(
        'No se puede hacer check-out mientras existan pedidos de room service en curso',
        409,
        'ACTIVE_ROOM_SERVICE_ORDERS'
      );
    }

    const { saldo, saldoDecimal } = await calcularSaldo(tx, id);
    if (saldoDecimal.gt(0)) {
      throw new AppError(
        `La reserva tiene un saldo pendiente de $${saldo}`,
        409,
        'PENDING_BALANCE'
      );
    }

    const updatedReservation = await repo.updateReservation(
      id,
      {
        status: 'CHECKED_OUT',
        account_status: 'CLOSED_PAID',
        actual_checkout: new Date(),
        invoice_uuid: crypto.randomUUID(),
        attended_by: requester.id,
      },
      tx
    );

    await repo.updateRoom(
      reservation.room_id,
      {
        occupancy_status: 'FREE',
        housekeeping_status: 'DIRTY',
      },
      tx
    );

    await repo.createOperationalTask(
      {
        module_type: 'HOUSEKEEPING',
        room_id: reservation.room_id,
        reservation_id: id,
        reported_by: requester.id,
        priority: 'HIGH',
        status: 'PENDING',
        description: `Limpieza de salida habitación ${reservation.rooms.number}`,
      },
      tx
    );

    return updatedReservation;
  });

const _checkOutOrig = exports.checkOut;
exports.checkOut = async (id, requester) => {
  const resv = await _checkOutOrig(id, requester);
  await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  return resv;
};
