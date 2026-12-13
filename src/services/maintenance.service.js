const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const {
  buildPagination,
  buildPaginationMeta,
} = require('../utils/pagination');
const { CACHE_PREFIX, invalidateByPrefix } = require('../utils/cache');
const repo = require('../models/maintenance.repository');

const ALLOWED_TRANSITIONS = {
  PENDING: 'IN_PROGRESS',
  IN_PROGRESS: 'RESOLVED',
  RESOLVED: 'CLOSED',
};

exports.listTasks = async (filters = {}) => {
  const pag = buildPagination(filters);
  const [items, total] = await repo.listTasks({
    status: filters.status,
    priority: filters.priority,
    room_id: filters.room_id,
    skip: pag.skip,
    take: pag.take,
  });
  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.createTask = async (data, requester) =>
  prisma.$transaction(async (tx) => {
    let room = null;
    if (data.room_id !== undefined) {
      room = await repo.findRoomById(data.room_id, tx);
      if (!room) {
        throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
      }
    }

    if (data.assigned_staff_id !== undefined) {
      const staff = await repo.findUserById(data.assigned_staff_id, tx);
      if (!staff) {
        throw new AppError('Técnico asignado no encontrado', 404, 'STAFF_NOT_FOUND');
      }
    }

    if (room && room.occupancy_status === 'FREE') {
      await repo.updateRoom(
        room.id,
        { occupancy_status: 'MAINTENANCE' },
        tx
      );
    }

    return repo.createTask(
      {
        module_type: 'MAINTENANCE',
        room_id: data.room_id,
        assigned_staff_id: data.assigned_staff_id,
        reported_by: requester.id,
        priority: data.priority,
        description: data.description,
        checklist: data.checklist,
        photo_url: data.photo_url,
        status: 'PENDING',
      },
      tx
    );
  });

const _createTaskOrig = exports.createTask;
exports.createTask = async (data, requester) => {
  const task = await _createTaskOrig(data, requester);
  await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  return task;
};

exports.updateTaskStatus = async (id, { status, checklist, assigned_staff_id }) =>
  prisma.$transaction(async (tx) => {
    const task = await repo.findTaskById(id, tx);
    if (!task || task.module_type !== 'MAINTENANCE') {
      throw new AppError('Ticket de mantenimiento no encontrado', 404, 'TASK_NOT_FOUND');
    }

    if (ALLOWED_TRANSITIONS[task.status] !== status) {
      throw new AppError(
        `Transición inválida: ${task.status} → ${status}`,
        409,
        'INVALID_TRANSITION'
      );
    }

    if (assigned_staff_id !== undefined) {
      const staff = await repo.findUserById(assigned_staff_id, tx);
      if (!staff) {
        throw new AppError('Técnico asignado no encontrado', 404, 'STAFF_NOT_FOUND');
      }
    }

    const updatedTask = await repo.updateTask(
      id,
      {
        status,
        ...(checklist !== undefined ? { checklist } : {}),
        ...(assigned_staff_id !== undefined ? { assigned_staff_id } : {}),
      },
      tx
    );

    if (
      status === 'CLOSED' &&
      task.room_id &&
      task.rooms?.occupancy_status === 'MAINTENANCE'
    ) {
      const otherOpen = await repo.countOtherOpenMaintenanceTasks(
        task.room_id,
        id,
        tx
      );
      if (otherOpen === 0) {
        await repo.updateRoom(
          task.room_id,
          {
            occupancy_status: 'FREE',
            housekeeping_status: 'DIRTY',
          },
          tx
        );
      }
    }

    return updatedTask;
  });

const _updateTaskStatusOrig = exports.updateTaskStatus;
exports.updateTaskStatus = async (id, payload) => {
  const updatedTask = await _updateTaskStatusOrig(id, payload);
  if (payload.status === 'CLOSED') {
    await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  }
  return updatedTask;
};

