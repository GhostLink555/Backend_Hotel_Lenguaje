const prisma = require('../../config/prisma');

const TASK_INCLUDE = {
  rooms: {
    select: {
      id: true,
      number: true,
      floor: true,
      occupancy_status: true,
      housekeeping_status: true,
    },
  },
  users_operational_tasks_assigned_staff_idTousers: {
    select: { id: true, first_name: true, last_name: true },
  },
  users_operational_tasks_reported_byTousers: {
    select: { id: true, first_name: true, last_name: true },
  },
};

exports.listTasks = ({ status, priority, room_id, skip, take } = {}) => {
  const where = {
    module_type: 'MAINTENANCE',
    ...(status !== undefined ? { status } : {}),
    ...(priority !== undefined ? { priority } : {}),
    ...(room_id !== undefined ? { room_id } : {}),
  };

  return Promise.all([
    prisma.operational_tasks.findMany({
      where,
      include: TASK_INCLUDE,
      orderBy: { created_at: 'desc' },
      skip,
      take,
    }),
    prisma.operational_tasks.count({ where }),
  ]);
};

exports.findTaskById = (id, db = prisma) =>
  db.operational_tasks.findUnique({
    where: { id },
    include: TASK_INCLUDE,
  });

exports.findRoomById = (id, db = prisma) =>
  db.rooms.findUnique({ where: { id } });

exports.findUserById = (id, db = prisma) =>
  db.users.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

exports.createTask = (data, db = prisma) =>
  db.operational_tasks.create({
    data,
    include: TASK_INCLUDE,
  });

exports.updateTask = (id, data, db = prisma) =>
  db.operational_tasks.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
    include: TASK_INCLUDE,
  });

exports.updateRoom = (id, data, db = prisma) =>
  db.rooms.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
  });

exports.countOtherOpenMaintenanceTasks = (roomId, excludeTaskId, db = prisma) =>
  db.operational_tasks.count({
    where: {
      module_type: 'MAINTENANCE',
      room_id: roomId,
      status: { not: 'CLOSED' },
      id: { not: excludeTaskId },
    },
  });

