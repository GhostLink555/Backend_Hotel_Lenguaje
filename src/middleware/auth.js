const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Verifica el JWT (HS256) y valida en base de datos que el usuario siga ACTIVE
 * y conserva su rol vigente (revocación inmediata de sesión).
 */
module.exports = async (req, _res, next) => {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return next(new AppError('Token requerido', 401, 'UNAUTHENTICATED'));
  }

  let payload;
  try {
    payload = jwt.verify(header.split(' ')[1], env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
  } catch {
    return next(new AppError('Token inválido o expirado', 401, 'INVALID_TOKEN'));
  }

  try {
    const dbUser = await prisma.users.findUnique({
      where: { id: payload.id },
      select: {
        id: true,
        email: true,
        status: true,
        roles: { select: { name: true } },
      },
    });

    if (!dbUser || dbUser.status !== 'ACTIVE') {
      return next(
        new AppError('Usuario inactivo o suspendido', 403, 'USER_INACTIVE')
      );
    }

    req.user = {
      id: dbUser.id,
      email: dbUser.email,
      role: dbUser.roles.name,
      status: dbUser.status,
      ...(payload.client_id !== undefined
        ? { client_id: payload.client_id }
        : {}),
    };

    return next();
  } catch (err) {
    return next(err);
  }
};
