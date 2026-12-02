/**
 * Mapeo de nombres semánticos (plan) a los nombres reales en `roles.name`.
 * IMPORTANTE: la tabla `roles` en la base de datos usa nombres en inglés.
 * Usa estas constantes en `authorize(...)` y validaciones de rol.
 */
module.exports = {
  GERENTE: 'ADMIN',
  RECEPCIONISTA: 'RECEPTIONIST',
  CAMARERA: 'HOUSEKEEPING',
  MESERO: 'WAITER',
  TECNICO: 'MAINTENANCE',
  HUESPED: 'GUEST',
};
