const prisma = require('../../config/prisma');
const ROLES = require('../../utils/roles');

const activeOverlapFilter = (from, to, now = new Date()) => ({
  OR: [
    { status: { in: ['CONFIRMED', 'CHECKED_IN'] } },
    {
      status: 'PENDING',
      OR: [{ expires_at: null }, { expires_at: { gt: now } }],
    },
  ],
  scheduled_checkin: { lt: to },
  scheduled_checkout: { gt: from },
});

exports.ensureGuestRole = (db = prisma) =>
  db.roles.upsert({
    where: { name: ROLES.HUESPED },
    update: {},
    create: {
      name: ROLES.HUESPED,
      description: 'Huésped del hotel',
    },
  });

exports.findUserByEmailWithRole = (email) =>
  prisma.users.findUnique({
    where: { email },
    include: { roles: { select: { id: true, name: true } } },
  });

exports.updateLastLogin = (id) =>
  prisma.users.update({
    where: { id },
    data: { last_login: new Date(), updated_at: new Date() },
  });

exports.createGuestUser = (data, db = prisma) => db.users.create({ data });

exports.findClientById = (id, db = prisma) =>
  db.clients.findUnique({ where: { id } });

exports.findClientByUserId = (userId, db = prisma) =>
  db.clients.findUnique({ where: { user_id: userId } });

exports.createClient = (data, db = prisma) => db.clients.create({ data });

exports.updateClient = (id, data, db = prisma) =>
  db.clients.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.updateGuestUser = (id, data, db = prisma) =>
  db.users.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.findRoomById = (id, db = prisma) =>
  db.rooms.findUnique({ where: { id } });

exports.cancelExpiredPendingReservations = (roomId, db = prisma) =>
  db.reservations.updateMany({
    where: {
      ...(roomId !== undefined ? { room_id: roomId } : {}),
      status: 'PENDING',
      expires_at: { lte: new Date() },
    },
    data: { status: 'CANCELLED', updated_at: new Date() },
  });

exports.countActivePendingByClient = (clientId, db = prisma) =>
  db.reservations.count({
    where: {
      client_id: clientId,
      status: 'PENDING',
      OR: [{ expires_at: null }, { expires_at: { gt: new Date() } }],
    },
  });

exports.findOverlappingReservation = (roomId, from, to, db = prisma) =>
  db.reservations.findFirst({
    where: {
      room_id: roomId,
      ...activeOverlapFilter(from, to),
    },
  });

exports.createReservation = (data, db = prisma) =>
  db.reservations.create({
    data,
    include: {
      rooms: {
        select: { id: true, number: true, floor: true, category_name: true },
      },
    },
  });

exports.listClientReservations = (clientId, { skip, take } = {}) => {
  const where = { client_id: clientId };
  return Promise.all([
    prisma.reservations.findMany({
      where,
      include: {
        rooms: {
          select: { id: true, number: true, floor: true, category_name: true },
        },
        account_charges: { orderBy: { created_at: 'asc' } },
        payments: { orderBy: { created_at: 'asc' } },
      },
      orderBy: { created_at: 'desc' },
      skip,
      take,
    }),
    prisma.reservations.count({ where }),
  ]);
};

exports.findClientReservationById = (id, clientId) =>
  prisma.reservations.findFirst({
    where: { id, client_id: clientId },
    include: { rooms: true },
  });

exports.createGuestRequest = (data) =>
  prisma.operational_tasks.create({
    data,
    include: {
      rooms: { select: { id: true, number: true, floor: true } },
    },
  });
