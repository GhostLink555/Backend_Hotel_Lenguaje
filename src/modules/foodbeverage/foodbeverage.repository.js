const prisma = require('../../config/prisma');

const ORDER_INCLUDE = {
  rooms: { select: { id: true, number: true, floor: true } },
  users: { select: { id: true, first_name: true, last_name: true } },
  reservations: { select: { id: true, reservation_code: true, status: true } },
  room_service_items: {
    include: {
      menu_items: { select: { id: true, name: true, category: true } },
    },
  },
};

exports.listMenuItems = ({ category, available } = {}) =>
  prisma.menu_items.findMany({
    where: {
      ...(category !== undefined
        ? { category: { equals: category, mode: 'insensitive' } }
        : {}),
      ...(available === 'true' ? { stock: { gt: 0 } } : {}),
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });

exports.findMenuItemById = (id, db = prisma) =>
  db.menu_items.findUnique({ where: { id } });

exports.createMenuItem = (data) => prisma.menu_items.create({ data });

exports.updateMenuItem = (id, data, db = prisma) =>
  db.menu_items.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.atomicDecrementStock = async (id, quantity, tx) => {
  const rows = await tx.$queryRaw`
    UPDATE menu_items
    SET stock = stock - ${quantity}, updated_at = NOW()
    WHERE id = ${id} AND stock >= ${quantity}
    RETURNING id, name, price, stock
  `;
  return rows[0] || null;
};

exports.incrementMenuItemStock = (id, quantity, tx) =>
  tx.menu_items.update({
    where: { id },
    data: {
      stock: { increment: quantity },
      updated_at: new Date(),
    },
  });

exports.findReservationById = (id, db = prisma) =>
  db.reservations.findUnique({ where: { id } });

exports.lockOrderForUpdate = (id, tx) =>
  tx.$queryRaw`SELECT id FROM room_service_orders WHERE id = ${id} FOR UPDATE`;

exports.listOrders = ({ status, room_id, reservation_id, skip, take } = {}) => {
  const where = {
    ...(status !== undefined ? { status } : {}),
    ...(room_id !== undefined ? { room_id } : {}),
    ...(reservation_id !== undefined ? { reservation_id } : {}),
  };

  return Promise.all([
    prisma.room_service_orders.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { created_at: 'desc' },
      skip,
      take,
    }),
    prisma.room_service_orders.count({ where }),
  ]);
};

exports.findOrderById = (id, db = prisma) =>
  db.room_service_orders.findUnique({
    where: { id },
    include: ORDER_INCLUDE,
  });

exports.createOrder = (data, items, db = prisma) =>
  db.room_service_orders.create({
    data: {
      ...data,
      room_service_items: {
        create: items,
      },
    },
    include: ORDER_INCLUDE,
  });

exports.updateOrderStatus = (id, status, db = prisma) =>
  db.room_service_orders.update({
    where: { id },
    data: { status, updated_at: new Date() },
    include: ORDER_INCLUDE,
  });

exports.createAccountCharge = (data, db = prisma) =>
  db.account_charges.create({ data });
