const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const ROLES = require('../utils/roles');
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
const repo = require('../models/housekeeping.repository');

const ROOM_TRANSITIONS = {
  DIRTY: { next: 'IN_PROGRESS', roles: [ROLES.CAMARERA] },
  IN_PROGRESS: { next: 'CLEAN', roles: [ROLES.CAMARERA] },
  CLEAN: { next: 'INSPECTED', roles: [ROLES.GERENTE, ROLES.RECEPCIONISTA] },
};

const TASK_TRANSITIONS = {
  PENDING: {
    next: 'IN_PROGRESS',
    roomStatus: 'IN_PROGRESS',
    roles: [ROLES.CAMARERA, ROLES.GERENTE],
  },
  IN_PROGRESS: {
    next: 'COMPLETED',
    roomStatus: 'CLEAN',
    roles: [ROLES.CAMARERA, ROLES.GERENTE],
  },
  COMPLETED: {
    next: 'INSPECTED',
    roomStatus: 'INSPECTED',
    roles: [ROLES.GERENTE, ROLES.RECEPCIONISTA],
  },
};

exports.listRooms = async (filters = {}) => {
  const st = filters.housekeeping_status || 'all';
  const fl = filters.floor !== undefined ? String(filters.floor) : 'all';
  const key = `${CACHE_PREFIX.HOUSEKEEPING_ROOMS}${st}:${fl}`;

  return withCache(key, CACHE_TTL.SHORT, async () => {
    const rooms = await repo.listRooms(filters);
    return rooms.map((r) => ({ ...r, base_price: Number(r.base_price) }));
  });
};

exports.updateRoomStatus = async (id, targetStatus, requester) => {
  const room = await repo.findRoomById(id);
  if (!room) {
    throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
  }

  const rule = ROOM_TRANSITIONS[room.housekeeping_status];
  if (!rule || rule.next !== targetStatus) {
    throw new AppError(
      `Transición de limpieza inválida: ${room.housekeeping_status} → ${targetStatus}`,
      409,
      'INVALID_TRANSITION'
    );
  }

  if (!rule.roles.includes(requester.role)) {
    throw new AppError(
      'Tu rol no tiene permiso para realizar esta transición de limpieza',
      403,
      'FORBIDDEN_TRANSITION'
    );
  }

  const updated = await repo.updateRoomHousekeepingStatus(id, targetStatus);
  await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  return { ...updated, base_price: Number(updated.base_price) };
};

exports.listTasks = async (filters = {}) => {
  const pag = buildPagination(filters);
  const [items, total] = await repo.listTasks({
    status: filters.status,
    assigned_staff_id: filters.assigned_staff_id,
    room_id: filters.room_id,
    skip: pag.skip,
    take: pag.take,
  });
  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.createTask = async (data, requester) => {
  const room = await repo.findRoomById(data.room_id);
  if (!room) {
    throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
  }

  if (data.assigned_staff_id !== undefined) {
    const staff = await repo.findUserById(data.assigned_staff_id);
    if (!staff) {
      throw new AppError('Personal asignado no encontrado', 404, 'STAFF_NOT_FOUND');
    }
  }

  return repo.createTask({
    module_type: 'HOUSEKEEPING',
    room_id: data.room_id,
    assigned_staff_id: data.assigned_staff_id,
    reported_by: requester.id,
    priority: data.priority,
    description: data.description,
    checklist: data.checklist,
    status: 'PENDING',
  });
};

exports.updateTaskStatus = async (id, { status, checklist }, requester) =>
  prisma.$transaction(async (tx) => {
    const task = await repo.findTaskById(id, tx);
    if (!task || task.module_type !== 'HOUSEKEEPING') {
      throw new AppError('Tarea de limpieza no encontrada', 404, 'TASK_NOT_FOUND');
    }

    const rule = TASK_TRANSITIONS[task.status];
    if (!rule || rule.next !== status) {
      throw new AppError(
        `Transición de tarea inválida: ${task.status} → ${status}`,
        409,
        'INVALID_TRANSITION'
      );
    }

    if (!rule.roles.includes(requester.role)) {
      throw new AppError(
        'Tu rol no tiene permiso para avanzar esta tarea a ese estado',
        403,
        'FORBIDDEN_TRANSITION'
      );
    }

    const updatedTask = await repo.updateTask(
      id,
      {
        status,
        ...(checklist !== undefined ? { checklist } : {}),
      },
      tx
    );

    if (task.room_id) {
      await repo.updateRoomHousekeepingStatus(task.room_id, rule.roomStatus, tx);
    }

    return updatedTask;
  });

const _updateTaskStatusOrig = exports.updateTaskStatus;
exports.updateTaskStatus = async (id, payload, requester) => {
  const updatedTask = await _updateTaskStatusOrig(id, payload, requester);
  await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  return updatedTask;
};

