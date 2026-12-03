const prisma = require('../../config/prisma');

const activeReservationOverlapFilter = (from, to, now = new Date()) => ({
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

exports.listClients = ({ search, skip, take } = {}) => {
  const where = search
    ? {
        OR: [
          { first_name: { contains: search, mode: 'insensitive' } },
          { last_name: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { document_number: { contains: search, mode: 'insensitive' } },
        ],
      }
    : undefined;

  return Promise.all([
    prisma.clients.findMany({
      where,
      orderBy: { created_at: 'desc' },
      skip,
      take,
    }),
    prisma.clients.count({ where }),
  ]);
};

exports.findClientById = (id, db = prisma) =>
  db.clients.findUnique({ where: { id } });

exports.createClient = (data) => prisma.clients.create({ data });

exports.updateClient = (id, data) =>
  prisma.clients.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.cancelExpiredPendingReservations = (roomId, db = prisma) =>
  db.reservations.updateMany({
    where: {
      ...(roomId !== undefined ? { room_id: roomId } : {}),
      status: 'PENDING',
      expires_at: { lte: new Date() },
    },
    data: { status: 'CANCELLED', updated_at: new Date() },
  });

exports.findAvailableRooms = (from, to, capacity) =>
  prisma.rooms.findMany({
    where: {
      occupancy_status: { not: 'MAINTENANCE' },
      ...(capacity !== undefined ? { max_capacity: { gte: capacity } } : {}),
      reservations: {
        none: activeReservationOverlapFilter(from, to),
      },
    },
    orderBy: { number: 'asc' },
  });

exports.findRoomById = (id, db = prisma) =>
  db.rooms.findUnique({ where: { id } });

exports.findOverlappingReservation = (
  roomId,
  from,
  to,
  excludeReservationId,
  db = prisma
) =>
  db.reservations.findFirst({
    where: {
      room_id: roomId,
      ...activeReservationOverlapFilter(from, to),
      ...(excludeReservationId !== undefined
        ? { id: { not: excludeReservationId } }
        : {}),
    },
  });

exports.lockReservationForUpdate = (id, tx) =>
  tx.$queryRaw`SELECT id FROM reservations WHERE id = ${id} FOR UPDATE`;

exports.findReservationById = (id, db = prisma) =>
  db.reservations.findUnique({
    where: { id },
    include: {
      clients: true,
      rooms: true,
    },
  });

exports.createReservation = (data, db = prisma) =>
  db.reservations.create({
    data,
    include: {
      clients: true,
      rooms: true,
    },
  });

exports.updateReservation = (id, data, db = prisma) =>
  db.reservations.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
    include: {
      clients: true,
      rooms: true,
    },
  });

exports.updateRoom = (id, data, db = prisma) =>
  db.rooms.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.createAccountCharge = (data, db = prisma) =>
  db.account_charges.create({ data });

exports.createPayment = (data, db = prisma) =>
  db.payments.create({ data });

exports.findPaymentById = (id, db = prisma) =>
  db.payments.findUnique({ where: { id } });

exports.updatePaymentStatus = (id, status, db = prisma) =>
  db.payments.update({
    where: { id },
    data: { status, updated_at: new Date() },
  });

exports.countActiveRoomServiceOrders = (reservationId, db = prisma) =>
  db.room_service_orders.count({
    where: {
      reservation_id: reservationId,
      status: { in: ['SENT_TO_KITCHEN', 'PREPARING', 'ON_THE_WAY'] },
    },
  });

exports.createOperationalTask = (data, db = prisma) =>
  db.operational_tasks.create({ data });

exports.getReservationFolioDetails = (reservationId) =>
  prisma.reservations.findUnique({
    where: { id: reservationId },
    include: {
      clients: true,
      rooms: true,
      account_charges: { orderBy: { created_at: 'asc' } },
      payments: { orderBy: { created_at: 'asc' } },
    },
  });
