---
name: hotel-backend-express
description: >
  Guía completa para construir el backend de un sistema de gestión hotelera con Express.js,
  siguiendo clean architecture (rutas → controladores → servicios → modelos) y las mejores
  prácticas de producción: JWT + RBAC, validación con Zod, manejo centralizado de errores,
  Helmet, rate limiting y respuestas REST estandarizadas.
  ÚSALA siempre que el usuario pida: crear un endpoint, servicio, middleware, controlador o
  cualquier lógica de negocio relacionada con los módulos hoteleros (Recepción, Housekeeping,
  Room Service, Mantenimiento, Administración, Huéspedes). También aplica cuando mencionen
  tablas como reservations, rooms, clients, payments, account_charges, room_service_orders,
  operational_tasks, menu_items, roles o users en un contexto hotelero con Express/Node.js.
---

# Hotel Backend — Express.js Skill

> Lee primero este archivo. Para detalles de un módulo específico ve a `references/<módulo>.md`.

---

## 1. Arquitectura del proyecto

```
src/
├── config/
│   ├── database.js        # Pool de conexión (pg / sequelize / prisma)
│   └── env.js             # Validación de variables de entorno
├── middlewares/
│   ├── auth.js            # Verifica JWT y adjunta req.user
│   ├── authorize.js       # RBAC: checkRole(...roles)
│   ├── validate.js        # Wrapper de Zod: validate(schema)
│   ├── errorHandler.js    # Manejador global de errores (último middleware)
│   └── rateLimiter.js     # express-rate-limit por ruta sensible
├── modules/
│   ├── administration/    # Módulo 1 — Gerencia
│   ├── frontdesk/         # Módulo 2 — Recepción
│   ├── housekeeping/      # Módulo 3 — Habitaciones
│   ├── maintenance/       # Módulo 4 — Mantenimiento
│   ├── foodbeverage/      # Módulo 5 — A&B / Room Service
│   └── guests/            # Módulo 6 — Portal de huéspedes
├── utils/
│   ├── AppError.js        # Clase de error con statusCode
│   ├── asyncHandler.js    # Elimina try/catch repetitivo
│   └── apiResponse.js     # Respuestas JSON estandarizadas
├── app.js                 # Configuración de Express (middleware globales)
└── server.js              # Levanta el servidor (listen)
```

Cada módulo sigue internamente la misma convención:

```
modules/<nombre>/
├── <nombre>.routes.js      # Solo define rutas + middlewares
├── <nombre>.controller.js  # Recibe req/res, llama al service
├── <nombre>.service.js     # Lógica de negocio pura (sin req/res)
├── <nombre>.repository.js  # Consultas SQL / ORM (sin lógica de negocio)
└── <nombre>.schema.js      # Esquemas Zod para validación
```

**Flujo de una petición:**
```
Router → [rateLimiter?] → [auth] → [authorize] → [validate] → Controller → Service → Repository → DB
                                                                                               ↓
                                                                                       Response (apiResponse)
```

---

## 2. Piezas reutilizables (siempre generarlas igual)

### 2.1 AppError y asyncHandler

```js
// utils/AppError.js
class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;        // e.g. 'ROOM_NOT_AVAILABLE'
    this.isOperational = true;
  }
}
module.exports = AppError;

// utils/asyncHandler.js
const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
module.exports = asyncHandler;
```

### 2.2 Respuesta estandarizada

```js
// utils/apiResponse.js
exports.success = (res, data, statusCode = 200, meta = {}) =>
  res.status(statusCode).json({ success: true, data, ...meta });

exports.created = (res, data) =>
  res.status(201).json({ success: true, data });

exports.noContent = (res) => res.status(204).send();
```

### 2.3 Manejador global de errores

```js
// middlewares/errorHandler.js
const AppError = require('../utils/AppError');

module.exports = (err, req, res, next) => {
  // Errores operacionales (nuestros): devolver al cliente
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code || null,
    });
  }
  // Errores de Zod (validación)
  if (err.name === 'ZodError') {
    return res.status(422).json({
      success: false,
      message: 'Error de validación',
      errors: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
  }
  // Errores de BD (ej. constraint violation pg)
  if (err.code === '23505') {  // unique_violation en PostgreSQL
    return res.status(409).json({ success: false, message: 'Registro duplicado' });
  }
  // Error inesperado: NO exponer detalles
  console.error('ERROR NO OPERACIONAL:', err);
  res.status(500).json({ success: false, message: 'Error interno del servidor' });
};
```

### 2.4 Middleware de autenticación JWT

```js
// middlewares/auth.js
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer '))
    throw new AppError('Token requerido', 401, 'UNAUTHENTICATED');

  try {
    const token = header.split(' ')[1];
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    throw new AppError('Token inválido o expirado', 401, 'INVALID_TOKEN');
  }
};
```

### 2.5 Middleware RBAC (roles del hotel)

```js
// middlewares/authorize.js
const AppError = require('../utils/AppError');

// Roles disponibles: GERENTE, RECEPCIONISTA, CAMARERA, TECNICO, MESERO, HUESPED
const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role))
    throw new AppError('No tienes permiso para esta acción', 403, 'FORBIDDEN');
  next();
};
module.exports = authorize;
```

### 2.6 Middleware de validación con Zod

```js
// middlewares/validate.js
module.exports = (schema) => (req, res, next) => {
  schema.parse({ body: req.body, params: req.params, query: req.query });
  next();
};
// Uso: router.post('/', validate(createReservationSchema), controller.create)
```

---

## 3. Configuración de app.js

```js
// app.js
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Seguridad
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.json({ limit: '10kb' }));  // Evita payloads gigantes

// Rate limit global
app.use('/api/', rateLimit({ windowMs: 15 * 60 * 1000, max: 300 }));

// Rutas
app.use('/api/v1/auth',         require('./modules/administration/auth.routes'));
app.use('/api/v1/admin',        require('./modules/administration/administration.routes'));
app.use('/api/v1/frontdesk',    require('./modules/frontdesk/frontdesk.routes'));
app.use('/api/v1/housekeeping', require('./modules/housekeeping/housekeeping.routes'));
app.use('/api/v1/maintenance',  require('./modules/maintenance/maintenance.routes'));
app.use('/api/v1/food',         require('./modules/foodbeverage/foodbeverage.routes'));
app.use('/api/v1/guests',       require('./modules/guests/guests.routes'));

// Health check
app.get('/health', (_, res) => res.json({ status: 'ok' }));

// 404
app.use((req, res) => res.status(404).json({ success: false, message: 'Ruta no encontrada' }));

// Error handler SIEMPRE al final
app.use(errorHandler);

module.exports = app;
```

---

## 4. Tabla de módulos y permisos

| Módulo | Roles con acceso | Tablas principales |
|---|---|---|
| Administración & Gerencia | GERENTE | roles, users, rooms (base_price), payments, account_charges |
| Recepción | GERENTE, RECEPCIONISTA | clients, reservations, rooms, payments |
| Housekeeping | GERENTE, CAMARERA | rooms (housekeeping_status), operational_tasks |
| Mantenimiento | GERENTE, TECNICO | operational_tasks, rooms |
| Food & Beverage | GERENTE, MESERO | menu_items, room_service_orders, room_service_items, account_charges |
| Portal Huéspedes | HUESPED | clients, reservations, operational_tasks |

---

## 5. Reglas de negocio críticas (aplicar SIEMPRE)

### Habitaciones — Estados y transiciones

```
rooms.occupation_status:
  FREE → OCCUPIED    (al hacer check-in)
  OCCUPIED → FREE    (al hacer check-out + limpieza completada)
  FREE → MAINTENANCE (al abrir ticket de mantenimiento)
  MAINTENANCE → FREE (al cerrar ticket)

rooms.housekeeping_status:
  DIRTY → CLEANING → CLEAN → INSPECTED
  (Solo CAMARERA puede avanzar DIRTY→CLEANING→CLEAN)
  (Solo GERENTE/RECEPCIONISTA puede marcar INSPECTED)
```

**Regla clave**: Una habitación solo se puede reservar si `occupation_status = 'FREE'`
y `housekeeping_status = 'INSPECTED'`.

### Reservaciones — Ciclo de vida

```
PENDING → CONFIRMED → CHECKED_IN → CHECKED_OUT
        ↘ CANCELLED
```

- `PENDING`: Creada por el huésped desde la web (Módulo 6).
- `CONFIRMED`: Recepción confirma y asigna habitación + `nightly_rate_applied` + `digital_key_code`.
- `CHECKED_IN`: Se registra `check_in_actual`, habitación pasa a `OCCUPIED`.
- `CHECKED_OUT`: Se registra `check_out_actual`, se genera cargo final en `payments`.

**Regla clave**: `nightly_rate_applied` se **congela** al momento de confirmar (no usar `base_price` actual al facturar).

### Cargos a la cuenta (account_charges)

Orígenes válidos: `ROOM_SERVICE`, `MINIBAR`, `LAUNDRY`, `EXTRA_SERVICES`.
- Siempre asociar a una `reservation_id` activa (status `CHECKED_IN`).
- Al check-out: sumar todos los `account_charges` pendientes al total del `payment`.

### Room Service — Flujo

```
Pedido creado (PENDING) → En preparación (PREPARING) → En camino (ON_THE_WAY) → Entregado (DELIVERED)
```
- Al pasar a `DELIVERED`, crear automáticamente el `account_charge` con `origin = 'ROOM_SERVICE'`.
- El `account_charge` queda en estado `PENDING` hasta el check-out.

---

## 6. Convenciones de código para cada capa

### Rutas (solo routing)
```js
// frontdesk/frontdesk.routes.js
const router = require('express').Router();
const auth = require('../../middlewares/auth');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const ctrl = require('./frontdesk.controller');
const { createReservationSchema } = require('./frontdesk.schema');

router.post('/reservations',
  auth,
  authorize('GERENTE', 'RECEPCIONISTA'),
  validate(createReservationSchema),
  ctrl.createReservation
);

module.exports = router;
```

### Controlador (coordinación, sin lógica)
```js
// frontdesk/frontdesk.controller.js
const asyncHandler = require('../../utils/asyncHandler');
const { success, created } = require('../../utils/apiResponse');
const service = require('./frontdesk.service');

exports.createReservation = asyncHandler(async (req, res) => {
  const reservation = await service.createReservation(req.body, req.user);
  created(res, reservation);
});
```

### Servicio (lógica de negocio)
```js
// frontdesk/frontdesk.service.js
const AppError = require('../../utils/AppError');
const repo = require('./frontdesk.repository');

exports.createReservation = async (data, currentUser) => {
  // 1. Verificar disponibilidad
  const room = await repo.findRoomById(data.room_id);
  if (!room) throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
  if (room.occupation_status !== 'FREE' || room.housekeeping_status !== 'INSPECTED')
    throw new AppError('Habitación no disponible', 409, 'ROOM_NOT_AVAILABLE');

  // 2. Congelar precio
  const payload = { ...data, nightly_rate_applied: room.base_price };

  // 3. Crear reserva
  return repo.createReservation(payload);
};
```

### Repository (solo SQL)
```js
// frontdesk/frontdesk.repository.js
const db = require('../../config/database');

exports.findRoomById = (id) =>
  db.query('SELECT * FROM rooms WHERE id = $1', [id]).then((r) => r.rows[0]);

exports.createReservation = (data) =>
  db.query(
    `INSERT INTO reservations (client_id, room_id, check_in_date, check_out_date,
      nightly_rate_applied, status, digital_key_code)
     VALUES ($1,$2,$3,$4,$5,'CONFIRMED', gen_random_uuid())
     RETURNING *`,
    [data.client_id, data.room_id, data.check_in_date, data.check_out_date, data.nightly_rate_applied]
  ).then((r) => r.rows[0]);
```

---

## 7. Referencias detalladas por módulo

Para lógica de negocio avanzada de cada módulo, lee el archivo correspondiente:

| Módulo | Archivo de referencia |
|---|---|
| Administración & Gerencia | `references/administration.md` |
| Recepción (Front Desk) | `references/frontdesk.md` |
| Housekeeping | `references/housekeeping.md` |
| Mantenimiento | `references/maintenance.md` |
| Food & Beverage | `references/foodbeverage.md` |
| Portal Huéspedes | `references/guests.md` |

---

## 8. Checklist de calidad para cada endpoint

Antes de entregar cualquier endpoint, verificar:

- [ ] Ruta limpia (sin lógica de negocio)
- [ ] Autenticación (`auth` middleware presente)
- [ ] Autorización (roles correctos con `authorize`)
- [ ] Validación de entrada (esquema Zod aplicado)
- [ ] Lógica en el **service**, consultas en el **repository**
- [ ] Uso de `asyncHandler` (sin try/catch manual)
- [ ] Respuesta con `apiResponse.success/created/noContent`
- [ ] Errores lanzados con `AppError` (nunca `res.status().json()` en el service)
- [ ] Reglas de negocio del módulo aplicadas (ver sección 5 y referencias)
