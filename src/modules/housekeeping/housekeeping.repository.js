const prisma = require('../../config/prisma');

exports.listRooms = ({ housekeeping_status, floor } = {}) =>
  prisma.rooms.findMany({
    where: {
      ...(housekeeping_status !== undefined ? { housekeeping_status } : {}),
      ...(floor !== undefined ? { floor } : {}),
    },
    orderBy: [{ floor: 'asc' }, { number: 'asc' }],
  });

exports.findRoomById = (id, db = prisma) =>
  db.rooms.findUnique({ where: { id } });

exports.updateRoomHousekeepingStatus = (id, housekeeping_status, db = prisma) =>
  db.rooms.update({
    where: { id },
    data: { housekeeping_status, updated_at: new Date() },
  });

exports.listTasks = ({ status, assigned_staff_id, room_id, skip, take } = {}) => {
  const where = {
    module_type: 'HOUSEKEEPING',
    ...(status !== undefined ? { status } : {}),
    ...(assigned_staff_id !== undefined ? { assigned_staff_id } : {}),
    ...(room_id !== undefined ? { room_id } : {}),
  };

  return Promise.all([
    prisma.operational_tasks.findMany({
      where,
      include: {
        rooms: {
          select: {
            id: true,
            number: true,
            floor: true,
            housekeeping_status: true,
          },
        },
        users_operational_tasks_assigned_staff_idTousers: {
          select: { id: true, first_name: true, last_name: true },
        },
      },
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
    include: { rooms: true },
  });

exports.findUserById = (id) =>
  prisma.users.findUnique({
    where: { id },
    select: { id: true, status: true },
  });

exports.createTask = (data) =>
  prisma.operational_tasks.create({
    data,
    include: {
      rooms: {
        select: { id: true, number: true, floor: true, housekeeping_status: true },
      },
    },
  });

exports.updateTask = (id, data, db = prisma) =>
  db.operational_tasks.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
    include: {
      rooms: {
        select: { id: true, number: true, floor: true, housekeeping_status: true },
      },
    },
  });

