# Módulo 1 — Administración & Gerencia

## Responsabilidades
- CRUD de usuarios y roles del personal
- Ajuste de precios base (`rooms.base_price`) por temporada
- Consulta de reportes financieros (payments, account_charges)
- Acceso exclusivo: solo rol `GERENTE`

## Tablas involucradas
- `roles` — cargos del hotel
- `users` — personal, turnos, hashes de contraseña
- `rooms` — campo `base_price`
- `payments` — pagos registrados
- `account_charges` — cargos por servicio por reservación

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/v1/admin/users` | Listar personal |
| POST | `/api/v1/admin/users` | Crear usuario del hotel |
| PATCH | `/api/v1/admin/users/:id` | Actualizar datos/turno |
| DELETE | `/api/v1/admin/users/:id` | Desactivar usuario (soft delete) |
| GET | `/api/v1/admin/roles` | Listar roles |
| PATCH | `/api/v1/admin/rooms/:id/price` | Actualizar precio base |
| GET | `/api/v1/admin/reports/revenue` | Reporte de ingresos |
| GET | `/api/v1/admin/reports/revenue/by-department` | Ingresos por departamento |

---

## Esquemas Zod

```js
const { z } = require('zod');

const createUserSchema = z.object({
  body: z.object({
    name: z.string().min(2).max(100),
    email: z.string().email(),
    password: z.string().min(8),
    role_id: z.number().int().positive(),
    shift: z.enum(['MORNING', 'AFTERNOON', 'NIGHT']),
  }),
});

const updateRoomPriceSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({ base_price: z.number().positive() }),
});

const revenueReportSchema = z.object({
  query: z.object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }),
});
```

---

## Lógica de negocio

### Creación de usuarios
1. Verificar que el `role_id` exista en la tabla `roles`.
2. Hashear la contraseña con `bcrypt` (saltRounds ≥ 12).
3. **Nunca** devolver el campo `password_hash` en las respuestas.
4. Soft delete: añadir campo `is_active = false` en lugar de borrar.

```js
// administration.service.js
const bcrypt = require('bcrypt');
const AppError = require('../../utils/AppError');
const repo = require('./administration.repository');

exports.createUser = async (data) => {
  const role = await repo.findRoleById(data.role_id);
  if (!role) throw new AppError('Rol no encontrado', 404, 'ROLE_NOT_FOUND');

  const password_hash = await bcrypt.hash(data.password, 12);
  const user = await repo.createUser({ ...data, password_hash });

  const { password_hash: _, ...safeUser } = user;  // nunca exponer el hash
  return safeUser;
};
```

### Reporte de ingresos por departamento
Consultar `account_charges.origin` agrupado por departamento y sumar montos.

```sql
-- SQL de ejemplo para el reporte
SELECT
  ac.origin        AS department,
  SUM(ac.amount)   AS total_revenue,
  COUNT(*)         AS total_transactions
FROM account_charges ac
JOIN reservations r ON ac.reservation_id = r.id
WHERE ac.created_at BETWEEN $1 AND $2
  AND ac.status = 'PAID'
GROUP BY ac.origin
ORDER BY total_revenue DESC;
```

### Actualización de precio base
- El cambio en `base_price` **NO** afecta reservas ya confirmadas.
- Solo impacta reservaciones futuras (el precio se congela en la confirmación).

---

## Auth — Login de personal

```js
// auth.service.js
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const AppError = require('../../utils/AppError');
const repo = require('./auth.repository');

exports.login = async ({ email, password }) => {
  const user = await repo.findUserByEmail(email);
  if (!user || !user.is_active)
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid)
    throw new AppError('Credenciales inválidas', 401, 'INVALID_CREDENTIALS');

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role_name },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '8h' }
  );

  return { token, user: { id: user.id, name: user.name, role: user.role_name } };
};
```

**Rate limit especial para login** (más estricto):
```js
// auth.routes.js
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
router.post('/login', loginLimiter, validate(loginSchema), ctrl.login);
```
