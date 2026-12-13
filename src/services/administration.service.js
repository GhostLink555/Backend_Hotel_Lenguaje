const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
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
const repo = require('../models/administration.repository');

const BCRYPT_ROUNDS = 12;

const startOfDay = (date) =>
  new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );

const endOfDay = (date) =>
  new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      23,
      59,
      59,
      999
    )
  );

const buildDateRange = ({ from, to } = {}) => {
  const rangeTo = to ? endOfDay(to) : new Date();
  const rangeFrom = from
    ? startOfDay(from)
    : new Date(rangeTo.getTime() - 30 * 24 * 60 * 60 * 1000);

  return { from: rangeFrom, to: rangeTo };
};

exports.login = async ({ email, password }) => {
  const user = await repo.findUserByEmailWithRole(email);
  if (!user) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');
  }

  if (user.status !== 'ACTIVE') {
    throw new AppError('Usuario inactivo o suspendido', 403, 'USER_INACTIVE');
  }

  const token = jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.roles.name,
      status: user.status,
    },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: env.JWT_EXPIRES_IN }
  );

  const safeUser = await repo.updateLastLogin(user.id);

  return { token, user: safeUser };
};

exports.createUser = async (data) => {
  const role = await repo.findRoleById(data.role_id);
  if (!role) {
    throw new AppError('Rol no encontrado', 400, 'ROLE_NOT_FOUND');
  }

  const { password, ...rest } = data;
  const password_hash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  return repo.createUser({ ...rest, password_hash });
};

exports.listUsers = async (filters = {}) => {
  const pag = buildPagination(filters);
  const [items, total] = await repo.listUsers({
    role_id: filters.role_id,
    status: filters.status,
    skip: pag.skip,
    take: pag.take,
  });
  return { items, meta: buildPaginationMeta(total, pag) };
};

exports.updateUser = async (id, data, requester) => {
  const target = await repo.findUserById(id);
  if (!target) {
    throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
  }

  if (data.role_id !== undefined) {
    const role = await repo.findRoleById(data.role_id);
    if (!role) {
      throw new AppError('Rol no encontrado', 400, 'ROLE_NOT_FOUND');
    }
  }

  const isSelf = requester && requester.id === id;
  const deactivating = data.status !== undefined && data.status !== 'ACTIVE';

  if (isSelf && deactivating) {
    throw new AppError(
      'No puedes desactivar tu propio usuario',
      409,
      'CANNOT_DEACTIVATE_SELF'
    );
  }

  const stopsBeingActiveManager =
    target.roles.name === ROLES.GERENTE &&
    target.status === 'ACTIVE' &&
    ((data.status !== undefined && data.status !== 'ACTIVE') ||
      (data.role_id !== undefined && data.role_id !== target.role_id));

  if (stopsBeingActiveManager) {
    const otherManagers = await repo.countActiveManagers(id);
    if (otherManagers === 0) {
      throw new AppError(
        'No se puede desactivar ni cambiar de rol al último gerente activo',
        409,
        'LAST_ACTIVE_MANAGER'
      );
    }
  }

  return repo.updateUser(id, data);
};

exports.deleteUser = async (id, requester) => {
  const target = await repo.findUserById(id);
  if (!target) {
    throw new AppError('Usuario no encontrado', 404, 'USER_NOT_FOUND');
  }

  if (requester && requester.id === id) {
    throw new AppError(
      'No puedes eliminar tu propio usuario',
      409,
      'CANNOT_DELETE_SELF'
    );
  }

  const isActiveManager =
    target.roles.name === ROLES.GERENTE && target.status === 'ACTIVE';

  if (isActiveManager) {
    const otherManagers = await repo.countActiveManagers(id);
    if (otherManagers === 0) {
      throw new AppError(
        'No se puede eliminar al último gerente activo',
        409,
        'LAST_ACTIVE_MANAGER'
      );
    }
  }

  return repo.updateUser(id, { status: 'INACTIVE' });
};

exports.listRoles = () =>
  withCache(CACHE_PREFIX.ROLES, CACHE_TTL.LONG, () => repo.listRoles());

exports.updateRoomPrice = async (id, base_price) => {
  const room = await repo.findRoomById(id);
  if (!room) {
    throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
  }

  const updated = await repo.updateRoomPrice(id, base_price);
  await invalidateByPrefix(CACHE_PREFIX.HOUSEKEEPING_ROOMS);
  return { ...updated, base_price: Number(updated.base_price) };
};

exports.getRevenue = async (query) => {
  const { from, to } = buildDateRange(query);
  const key = `${CACHE_PREFIX.REVENUE}${from.toISOString().slice(0, 10)}:${to.toISOString().slice(0, 10)}`;

  return withCache(key, CACHE_TTL.LONG, async () => {
    const result = await repo.sumAppliedPayments(from, to);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      total: Number(result._sum.amount ?? 0),
      transactions: result._count._all,
    };
  });
};

exports.getRevenueByDepartment = async (query) => {
  const { from, to } = buildDateRange(query);
  const key = `${CACHE_PREFIX.REVENUE_DEPT}${from.toISOString().slice(0, 10)}:${to.toISOString().slice(0, 10)}`;

  return withCache(key, CACHE_TTL.LONG, async () => {
    const rows = await repo.chargesByDepartment(from, to);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      departments: rows.map((row) => ({
        department: row.module_origin,
        total: Number(row._sum.amount ?? 0),
        transactions: row._count._all,
      })),
    };
  });
};
