const { Prisma } = require('@prisma/client');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const {
  buildPagination,
  buildPaginationMeta,
} = require('../utils/pagination');
const {
  CACHE_TTL,
  CACHE_PREFIX,
  withCache,
  invalidateByPrefix,
} = require('../utils/cache');
const repo = require('../models/foodbeverage.repository');

const ALLOWED_TRANSITIONS = {
  SENT_TO_KITCHEN: ['PREPARING', 'CANCELLED'],
  PREPARING: ['ON_THE_WAY', 'CANCELLED'],
  ON_THE_WAY: ['DELIVERED', 'CANCELLED'],
};

const formatMenuItem = (item) => ({
  ...item,
  price: Number(item.price),
});

exports.listMenu = async (filters = {}) => {
  const cat = (filters.category || 'all').toLowerCase();
  const avail = filters.available || 'all';
  const key = `${CACHE_PREFIX.MENU}${cat}:${avail}`;

  return withCache(key, CACHE_TTL.SHORT, async () => {
    const items = await repo.listMenuItems(filters);
    return items.map(formatMenuItem);
  });
};

exports.createMenuItem = async (data) => {
  const created = await repo.createMenuItem(data);
  await invalidateByPrefix(CACHE_PREFIX.MENU);
  return formatMenuItem(created);
};

exports.updateMenuItem = async (id, data) => {
  const existing = await repo.findMenuItemById(id);
  if (!existing) {
    throw new AppError(
      'Producto del menú no encontrado',
      404,
      'MENU_ITEM_NOT_FOUND'
    );
  }
  const updated = await repo.updateMenuItem(id, data);
  await invalidateByPrefix(CACHE_PREFIX.MENU);
  return formatMenuItem(updated);
};

exports.listOrders = async (filters = {}) => {
  const pag = buildPagination(filters);
  const [items, total] = await repo.listOrders({
    status: filters.status,
    room_id: filters.room_id,
    reservation_id: filters.reservation_id,
    skip: pag.skip,
    take: pag.take,
  });
  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.createOrder = async ({ reservation_id, items }, requester) =>
  prisma.$transaction(async (tx) => {
    const reservation = await repo.findReservationById(reservation_id, tx);
    if (!reservation) {
      throw new AppError('Reserva no encontrada', 404, 'RESERVATION_NOT_FOUND');
    }

    if (
      reservation.status !== 'CHECKED_IN' ||
      reservation.account_status !== 'OPEN'
    ) {
      throw new AppError(
        'Solo se permiten pedidos para reservas CHECKED_IN con cuenta abierta',
        409,
        'RESERVATION_NOT_ACTIVE'
      );
    }

    // Agrupar cantidades y ordenar por ID para evitar deadlocks en concurrencia
    const grouped = new Map();
    for (const entry of items) {
      grouped.set(
        entry.menu_item_id,
        (grouped.get(entry.menu_item_id) || 0) + entry.quantity
      );
    }

    const sortedEntries = [...grouped.entries()].sort(([a], [b]) => a - b);
    const orderItems = [];

    for (const [menuItemId, quantity] of sortedEntries) {
      const updated = await repo.atomicDecrementStock(menuItemId, quantity, tx);
      if (!updated) {
        const existing = await repo.findMenuItemById(menuItemId, tx);
        if (!existing) {
          throw new AppError(
            `Producto del menú #${menuItemId} no encontrado`,
            404,
            'MENU_ITEM_NOT_FOUND'
          );
        }
        throw new AppError(
          `Stock insuficiente para "${existing.name}" (disponible: ${existing.stock})`,
          409,
          'INSUFFICIENT_STOCK'
        );
      }

      orderItems.push({
        menu_item_id: menuItemId,
        quantity,
        unit_price: updated.price,
      });
    }

    const createdOrder = await repo.createOrder(
      {
        room_id: reservation.room_id,
        waiter_id: requester.id,
        reservation_id,
        status: 'SENT_TO_KITCHEN',
      },
      orderItems,
      tx
    );
    return createdOrder;
  });

const _createOrderOrig = exports.createOrder;
exports.createOrder = async (payload, requester) => {
  const order = await _createOrderOrig(payload, requester);
  await invalidateByPrefix(CACHE_PREFIX.MENU);
  return order;
};

exports.updateOrderStatus = async (id, targetStatus, requester) =>
  prisma.$transaction(async (tx) => {
    await repo.lockOrderForUpdate(id, tx);
    const order = await repo.findOrderById(id, tx);
    if (!order) {
      throw new AppError(
        'Pedido de room service no encontrado',
        404,
        'ORDER_NOT_FOUND'
      );
    }

    const allowedNext = ALLOWED_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(targetStatus)) {
      throw new AppError(
        `Transición de pedido inválida: ${order.status} → ${targetStatus}`,
        409,
        'INVALID_TRANSITION'
      );
    }

    const updatedOrder = await repo.updateOrderStatus(id, targetStatus, tx);

    if (targetStatus === 'CANCELLED') {
      const sortedItems = [...order.room_service_items].sort(
        (a, b) => a.menu_item_id - b.menu_item_id
      );
      for (const item of sortedItems) {
        await repo.incrementMenuItemStock(item.menu_item_id, item.quantity, tx);
      }
    }

    if (targetStatus === 'DELIVERED') {
      const totalDec = order.room_service_items.reduce(
        (acc, item) =>
          acc.plus(new Prisma.Decimal(item.unit_price).mul(item.quantity)),
        new Prisma.Decimal(0)
      );

      await repo.createAccountCharge(
        {
          reservation_id: order.reservation_id,
          registered_by: requester.id,
          concept: `Room Service Orden #${order.id}`,
          amount: totalDec.toFixed(2),
          module_origin: 'ROOM_SERVICE',
        },
        tx
      );
    }

    return updatedOrder;
  });

const _updateOrderStatusOrig = exports.updateOrderStatus;
exports.updateOrderStatus = async (id, targetStatus, requester) => {
  const updatedOrder = await _updateOrderStatusOrig(id, targetStatus, requester);
  if (targetStatus === 'CANCELLED') {
    await invalidateByPrefix(CACHE_PREFIX.MENU);
  }
  if (targetStatus === 'DELIVERED') {
    await invalidateByPrefix(CACHE_PREFIX.REVENUE_DEPT);
  }
  return updatedOrder;
};
