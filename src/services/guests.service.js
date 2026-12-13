const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const ROLES = require('../utils/roles');
const { calcularSaldoDesdeRegistros } = require('../utils/folio');
const {
  buildPagination,
  buildPaginationMeta,
} = require('../utils/pagination');
const { CACHE_PREFIX, delCache } = require('../utils/cache');
const repo = require('../models/guests.repository');

const BCRYPT_ROUNDS = 12;
const PENDING_TTL_MS = 30 * 60 * 1000;
const MAX_PENDING_PER_CLIENT = 2;

const generateReservationCode = () => {
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase().slice(-5);
  return `WEB-${stamp}-${random}`;
};

const signGuestToken = (user, client) =>
  jwt.sign(
    {
      id: user.id,
      client_id: client.id,
      email: user.email,
      role: ROLES.HUESPED,
      status: user.status,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );

/**
 * Resuelve siempre el perfil de cliente mediante la FK inmutable `clients.user_id`.
 */
const resolveClientByUser = async (requester, db = prisma) => {
  const client = await repo.findClientByUserId(requester.id, db);
  if (!client) {
    throw new AppError(
      'Perfil de huésped no encontrado',
      404,
      'CLIENT_NOT_FOUND'
    );
  }
  return client;
};

exports.register = async (data) => {
  const password_hash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

  const { user, client } = await prisma.$transaction(async (tx) => {
    const guestRole = await repo.ensureGuestRole(tx);

    const createdUser = await repo.createGuestUser(
      {
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        password_hash,
        phone: data.phone,
        role_id: guestRole.id,
        status: 'ACTIVE',
      },
      tx
    );

    const createdClient = await repo.createClient(
      {
        user_id: createdUser.id,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        phone: data.phone,
        document_type: data.document_type,
        document_number: data.document_number,
        preferences: data.preferences,
      },
      tx
    );

    return { user: createdUser, client: createdClient };
  });

  await delCache(CACHE_PREFIX.ROLES);
  const token = signGuestToken(user, client);
  return { token, guest: client };
};

exports.login = async ({ email, password }) => {
  const user = await repo.findUserByEmailWithRole(email);
  if (!user || user.roles?.name !== ROLES.HUESPED) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError('Usuario inactivo o suspendido', 403, 'USER_INACTIVE');
  }

  const client = await repo.findClientByUserId(user.id);
  if (!client) {
    throw new AppError(
      'Perfil de huésped no encontrado',
      404,
      'CLIENT_NOT_FOUND'
    );
  }

  await repo.updateLastLogin(user.id);
  const token = signGuestToken(user, client);

  return { token, guest: client };
};

exports.getMe = (requester) => resolveClientByUser(requester);

exports.updateMe = async (requester, data) =>
  prisma.$transaction(async (tx) => {
    const client = await resolveClientByUser(requester, tx);
    const updatedClient = await repo.updateClient(client.id, data, tx);

    const userSyncData = {};
    if (data.first_name !== undefined) userSyncData.first_name = data.first_name;
    if (data.last_name !== undefined) userSyncData.last_name = data.last_name;
    if (data.phone !== undefined) userSyncData.phone = data.phone;

    if (Object.keys(userSyncData).length > 0) {
      await repo.updateGuestUser(requester.id, userSyncData, tx);
    }

    return updatedClient;
  });

exports.createReservation = async (requester, data) =>
  prisma.$transaction(async (tx) => {
    const client = await resolveClientByUser(requester, tx);

    const room = await repo.findRoomById(data.room_id, tx);
    if (!room) {
      throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
    }

    if (room.occupancy_status === 'MAINTENANCE') {
      throw new AppError(
        'La habitación está en mantenimiento',
        409,
        'ROOM_IN_MAINTENANCE'
      );
    }

    await repo.cancelExpiredPendingReservations(data.room_id, tx);

    const pendingCount = await repo.countActivePendingByClient(client.id, tx);
    if (pendingCount >= MAX_PENDING_PER_CLIENT) {
      throw new AppError(
        `No puedes tener más de ${MAX_PENDING_PER_CLIENT} reservas pendientes activas`,
        409,
        'MAX_PENDING_RESERVATIONS'
      );
    }

    const overlap = await repo.findOverlappingReservation(
      data.room_id,
      data.scheduled_checkin,
      data.scheduled_checkout,
      tx
    );
    if (overlap) {
      throw new AppError(
        'La habitación no está disponible en ese rango de fechas',
        409,
        'ROOM_NOT_AVAILABLE'
      );
    }

    return repo.createReservation(
      {
        reservation_code: generateReservationCode(),
        client_id: client.id,
        room_id: data.room_id,
        nightly_rate_applied: room.base_price,
        scheduled_checkin: data.scheduled_checkin,
        scheduled_checkout: data.scheduled_checkout,
        expires_at: new Date(Date.now() + PENDING_TTL_MS),
        status: 'PENDING',
      },
      tx
    );
  });

exports.getMyReservations = async (requester, filters = {}) => {
  const client = await resolveClientByUser(requester);
  const pag = buildPagination(filters);
  const [reservations, total] = await repo.listClientReservations(client.id, {
    skip: pag.skip,
    take: pag.take,
  });

  const items = reservations.map((resv) => {
    const { totalCargos, totalPagos, saldo } = calcularSaldoDesdeRegistros(
      resv.account_charges,
      resv.payments
    );
    return {
      ...resv,
      nightly_rate_applied: Number(resv.nightly_rate_applied),
      folio: { totalCargos, totalPagos, saldo },
    };
  });

  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.createRequest = async (requester, data) => {
  const client = await resolveClientByUser(requester);
  const reservation = await repo.findClientReservationById(
    data.reservation_id,
    client.id
  );

  if (!reservation) {
    throw new AppError(
      'Reserva no encontrada para este huésped',
      404,
      'RESERVATION_NOT_FOUND'
    );
  }

  if (reservation.status !== 'CHECKED_IN') {
    throw new AppError(
      'Solo puedes enviar solicitudes durante una estadía activa (CHECKED_IN)',
      409,
      'RESERVATION_NOT_ACTIVE'
    );
  }

  return repo.createGuestRequest({
    module_type: 'GUEST_REQUEST',
    room_id: reservation.room_id,
    reservation_id: reservation.id,
    reported_by: requester.id,
    priority: data.priority,
    description: data.description,
    status: 'PENDING',
  });
};
