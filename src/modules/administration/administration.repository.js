const prisma = require('../../config/prisma');
const ROLES = require('../../utils/roles');

const SAFE_USER_SELECT = {
  id: true,
  first_name: true,
  last_name: true,
  email: true,
  phone: true,
  role_id: true,
  shift: true,
  status: true,
  last_login: true,
  created_at: true,
  updated_at: true,
  roles: { select: { id: true, name: true } },
};

const ROLE_SELECT = {
  id: true,
  name: true,
  description: true,
};

exports.findUserByEmailWithRole = (email) =>
  prisma.users.findUnique({
    where: { email },
    select: { ...SAFE_USER_SELECT, password_hash: true },
  });

exports.findUserById = (id) =>
  prisma.users.findUnique({
    where: { id },
    select: SAFE_USER_SELECT,
  });

exports.listUsers = ({ role_id, status, skip, take } = {}) => {
  const where = {
    ...(role_id !== undefined ? { role_id } : {}),
    ...(status !== undefined ? { status } : {}),
  };

  return Promise.all([
    prisma.users.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: { created_at: 'desc' },
      skip,
      take,
    }),
    prisma.users.count({ where }),
  ]);
};

exports.createUser = (data) =>
  prisma.users.create({
    data,
    select: SAFE_USER_SELECT,
  });

exports.updateUser = (id, data) =>
  prisma.users.update({
    where: { id },
    data: { ...data, updated_at: new Date() },
    select: SAFE_USER_SELECT,
  });

exports.updateLastLogin = (id) =>
  prisma.users.update({
    where: { id },
    data: { last_login: new Date(), updated_at: new Date() },
    select: SAFE_USER_SELECT,
  });

exports.findRoleById = (id) =>
  prisma.roles.findUnique({
    where: { id },
    select: ROLE_SELECT,
  });

exports.listRoles = () =>
  prisma.roles.findMany({
    select: ROLE_SELECT,
    orderBy: { id: 'asc' },
  });

exports.countActiveManagers = (excludeId) =>
  prisma.users.count({
    where: {
      status: 'ACTIVE',
      roles: { name: ROLES.GERENTE },
      ...(excludeId !== undefined ? { id: { not: excludeId } } : {}),
    },
  });

exports.findRoomById = (id) =>
  prisma.rooms.findUnique({ where: { id } });

exports.updateRoomPrice = (id, base_price) =>
  prisma.rooms.update({
    where: { id },
    data: { base_price, updated_at: new Date() },
  });

exports.sumAppliedPayments = (from, to) =>
  prisma.payments.aggregate({
    where: {
      status: 'APPLIED',
      created_at: { gte: from, lte: to },
    },
    _sum: { amount: true },
    _count: { _all: true },
  });

exports.chargesByDepartment = (from, to) =>
  prisma.account_charges.groupBy({
    by: ['module_origin'],
    where: { created_at: { gte: from, lte: to } },
    _sum: { amount: true },
    _count: { _all: true },
    orderBy: { _sum: { amount: 'desc' } },
  });
