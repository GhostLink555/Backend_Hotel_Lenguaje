# Plan de Desarrollo Backend — Sistema de Gestión Hotelera

Guía oficial de arquitectura, reglas de negocio y plan de trabajo por fases para el backend en
**Node.js (CommonJS) + Express 5 + Prisma 7 (`@prisma/adapter-pg`)** sobre las 11 tablas de `prisma/schema.prisma`.

> **Instrucción para agentes:** Lee este archivo completo antes de iniciar cualquier tarea.
> Apóyate en la skill `hotel-backend-express` (`.agents/skills/hotel-backend-skill/SKILL.md` y `.agents/skills/hotel-backend-skill/references/<módulo>.md`)
> para estructura y seguridad. Usa **siempre** los nombres exactos de modelos/columnas/enums
> de `prisma/schema.prisma` listados en la Sección 3. Marca cada tarea completada (`[ ]` → `[x]`).

---

## 1. Stack y Librerías

| Categoría | Librería | Versión |
|---|---|---|
| Framework | `express` | ^5.3.0 |
| ORM | `@prisma/client`, `@prisma/adapter-pg` | ^7.x |
| BD | `pg` | ^8.x |
| Auth | `bcrypt`, `jsonwebtoken` | — |
| Seguridad | `helmet`, `cors`, `express-rate-limit` | — |
| Validación | `zod` | ^4.6.x |
| Entorno | `dotenv` | — |

---

## 2. Arquitectura y Estructura de Carpetas

**Única estructura válida** (módulos, no capas planas):

```text
index.js                          # Entry point: arranca servidor, verifica BD
src/
├── app.js                        # Express + middlewares globales + rutas + errorHandler
├── config/
│   ├── db.js                     # Pool pg y testConnection()
│   └── prisma.js                 # Instancia compartida PrismaClient (PrismaPg)
├── middlewares/                  # ← SIEMPRE en plural
│   ├── auth.js                   # Verifica JWT → req.user; rechaza si status !== ACTIVE
│   ├── authorize.js              # RBAC: authorize(...roles)
│   ├── validate.js               # Zod con try/catch → next(err)
│   ├── rateLimiter.js            # global /api/, estricto /auth/login y /guests/
│   └── errorHandler.js           # AppError · ZodError(422) · P2002(409) · P2025(404) · 500
├── utils/
│   ├── AppError.js               # new AppError(message, statusCode, code)
│   ├── asyncHandler.js           # wrapper async para Express 4 compat (opcional en E5)
│   ├── apiResponse.js            # success() · created() · noContent()
│   └── folio.js                  # saldo = Σcargos − Σpagos(APPLIED)
└── modules/
    ├── administration/           # Módulo 1 — Auth, roles, usuarios, precios, reportes
    ├── frontdesk/                # Módulo 2 — Recepción: clientes, reservas, pagos, folio
    ├── housekeeping/             # Módulo 3 — Estados de limpieza y tareas HOUSEKEEPING
    ├── maintenance/              # Módulo 4 — Tickets MAINTENANCE con checklist y fotos
    ├── foodbeverage/             # Módulo 5 — Menú, stock, pedidos, cargo automático
    └── guests/                   # Módulo 6 — Portal web: reservas PENDING y GUEST_REQUEST
```

**Convención interna por módulo (obligatoria):**
```
<módulo>.routes.js      →  solo rutas + middlewares
<módulo>.schema.js      →  esquemas Zod (body, params, query)
<módulo>.controller.js  →  parsea req/res, llama al service
<módulo>.service.js     →  lógica de negocio pura (sin req/res)
<módulo>.repository.js  →  consultas Prisma (sin lógica de negocio)
```

**Convenciones obligatorias:**
- CommonJS (`require` / `module.exports`). No usar ESM ni TypeScript en `src/`.
- Reutilizar siempre `src/config/prisma.js` (una sola instancia).
- Operaciones con múltiples escrituras usan `prisma.$transaction([...])`.
- Mensajes de error en español orientados al usuario.
- **Nunca** devolver `password_hash` en ninguna respuesta.

---

## 3. Enums y Nombres Reales del Schema (Neon)

> ⚠️ Usar SIEMPRE estos nombres. La skill puede tener nombres distintos — el schema manda.

| Tabla / Campo | Valores válidos (enum real) |
|---|---|
| `rooms.occupancy_status` | `FREE` · `OCCUPIED` · `RESERVED` · `MAINTENANCE` |
| `rooms.housekeeping_status` | `DIRTY` · `IN_PROGRESS` · `CLEAN` · `INSPECTED` |
| `reservations.status` | `PENDING` · `CONFIRMED` · `CHECKED_IN` · `CHECKED_OUT` · `CANCELLED` |
| `reservations.account_status` | `OPEN` · `CLOSED_PAID` |
| `reservations` (campos fecha) | `scheduled_checkin` · `scheduled_checkout` · `actual_checkin` · `actual_checkout` |
| `account_charges.module_origin` | `ROOM` · `ROOM_SERVICE` · `FRONT_DESK` · `WEB` |
| `payments.payment_method` | `CARD` · `CASH` · `TRANSFER` |
| `payments.status` | `APPLIED` · `REJECTED` · `REFUNDED` |
| `users.status` | `ACTIVE` · `INACTIVE` · `SUSPENDED` |
| `users.shift` | `MORNING` · `AFTERNOON` · `NIGHT` |
| `clients.document_type` | `CI` · `PASSPORT` |
| `room_service_orders.status` | `SENT_TO_KITCHEN` · `PREPARING` · `ON_THE_WAY` · `DELIVERED` · `CANCELLED` |
| `operational_tasks.module_type` | `HOUSEKEEPING` · `MAINTENANCE` · `GUEST_REQUEST` |
| `operational_tasks.status` | `PENDING` · `IN_PROGRESS` · `COMPLETED` · `INSPECTED` · `RESOLVED` · `CLOSED` |
| `operational_tasks.priority` | `URGENT` · `HIGH` · `MEDIUM` · `LOW` · `PREVENTIVE` |

---

## 4. Reglas de Negocio Críticas

### 4.1 Estados de habitación y transiciones

```
occupancy_status:
  FREE       → OCCUPIED    (check-in confirmado)
  FREE       → MAINTENANCE (ticket URGENT/HIGH — solo si FREE)
  OCCUPIED   → FREE        (check-out)
  MAINTENANCE→ FREE        (cierre de ticket de mantenimiento)

  ⚠️ No bloquear habitaciones OCCUPIED al abrir ticket de mantenimiento.
     Solo registrar el ticket; el bloqueo aplica cuando esté FREE.

  ℹ️ El enum incluye RESERVED pero la implementación actual NO lo utiliza: la
     disponibilidad se controla por solapamiento de reservas activas y el
     check-in solo se permite cuando la habitación está físicamente FREE.

housekeeping_status:
  DIRTY → IN_PROGRESS → CLEAN → INSPECTED
  (CAMARERA:              DIRTY → IN_PROGRESS → CLEAN)
  (GERENTE/RECEPCIONISTA:                        CLEAN → INSPECTED)
  (Sistema automático:    cualquier → DIRTY  al hacer check-out)
```

### 4.2 Condición de check-in (ambas obligatorias)

```js
// Las DOS condiciones se validan juntas y por separado para mensajes claros
if (room.occupancy_status !== 'FREE')
  throw new AppError('La habitación no está libre', 409, 'ROOM_NOT_FREE');
if (!['CLEAN', 'INSPECTED'].includes(room.housekeeping_status))
  throw new AppError('La habitación no ha sido limpiada e inspeccionada', 409, 'ROOM_NOT_CLEAN');
```

### 4.3 Ciclo de vida de reservas

```
PENDING    → CONFIRMED   (recepción confirma: asigna room_id, congela nightly_rate_applied,
                          genera reservation_code y digital_key_code)
CONFIRMED  → CHECKED_IN  (check-in: registra actual_checkin, habitación → OCCUPIED,
                          crea cargo ROOM en account_charges)
CHECKED_IN → CHECKED_OUT (check-out: exige saldo ≤ 0, cierra account_status = CLOSED_PAID,
                          registra actual_checkout e invoice_uuid, habitación → FREE + DIRTY,
                          crea tarea HOUSEKEEPING automáticamente)
PENDING    → CANCELLED   (cancelación)
CONFIRMED  → CANCELLED   (cancelación)
```

**Regla clave:** `nightly_rate_applied` se **congela** al confirmar. Nunca recalcular con `base_price` al facturar.

### 4.4 Secuencia correcta de check-out

```
1. Calcular folio: Σ account_charges − Σ payments(APPLIED)   ← folio.js
2. Si saldo > 0 → registrar pago que cubre el saldo           ← endpoint POST /payments
3. Verificar saldo == 0
4. Ejecutar check-out en prisma.$transaction:
   a. reservations.status       = CHECKED_OUT
   b. reservations.account_status = CLOSED_PAID
   c. reservations.actual_checkout = now()
   d. reservations.invoice_uuid  = crypto.randomUUID()
   e. rooms.occupancy_status    = FREE
   f. rooms.housekeeping_status = DIRTY
   g. Crear operational_task    module_type=HOUSEKEEPING, status=PENDING
```

### 4.5 Room Service — flujo y cargo automático

```
SENT_TO_KITCHEN → PREPARING → ON_THE_WAY → DELIVERED
```
- Al crear pedido: validar reserva `CHECKED_IN` + `account_status = OPEN`, ejecutar descuento atómico condicional de stock (`UPDATE menu_items SET stock = stock - qty WHERE id = $id AND stock >= qty RETURNING ...`) y congelar `unit_price` en `room_service_items` dentro de `prisma.$transaction`.
- Al marcar `DELIVERED`: crear automáticamente `account_charges` con `module_origin = ROOM_SERVICE` usando `Prisma.Decimal`.
- Al marcar `CANCELLED` (desde `SENT_TO_KITCHEN`, `PREPARING` u `ON_THE_WAY`): devolver stock a `menu_items` dentro de la misma `prisma.$transaction`.

### 4.6 `folio.js` — cálculo de saldo

```js
// utils/folio.js
const calcularSaldo = async (prisma, reservationId) => {
  const cargos = await prisma.account_charges.aggregate({
    where: { reservation_id: reservationId },
    _sum: { amount: true },
  });
  const pagos = await prisma.payments.aggregate({
    where: { reservation_id: reservationId, status: 'APPLIED' },
    _sum: { amount: true },
  });
  const totalCargos = Number(cargos._sum.amount ?? 0);
  const totalPagos  = Number(pagos._sum.amount  ?? 0);
  return { totalCargos, totalPagos, saldo: totalCargos - totalPagos };
};
module.exports = { calcularSaldo };
```

---

## 5. Piezas Transversales (Código de Referencia)

### validate.js — con try/catch explícito

```js
// src/middlewares/validate.js
module.exports = (schema) => (req, res, next) => {
  try {
    schema.parse({ body: req.body, params: req.params, query: req.query });
    next();
  } catch (err) {
    next(err); // ZodError → errorHandler → 422
  }
};
```

### errorHandler.js — maneja AppError, Zod y Prisma

```js
// src/middlewares/errorHandler.js
module.exports = (err, req, res, next) => {
  // 1. Error operacional propio
  if (err.isOperational)
    return res.status(err.statusCode).json({
      success: false, message: err.message, code: err.code ?? null,
    });

  // 2. Error de validación Zod (v4 usa issues; v3 usa errors)
  if (err.name === 'ZodError') {
    const issues = err.issues ?? err.errors ?? [];
    return res.status(422).json({
      success: false,
      message: 'Error de validación',
      errors: issues.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
  }

  // 3. Errores de Prisma
  if (err.code === 'P2002')  // unique constraint
    return res.status(409).json({ success: false, message: 'Registro duplicado' });
  if (err.code === 'P2025')  // record not found
    return res.status(404).json({ success: false, message: 'Registro no encontrado' });

  // 4. Unique violation de pg directo
  if (err.code === '23505')
    return res.status(409).json({ success: false, message: 'Registro duplicado' });

  // 5. Error inesperado — nunca exponer detalles
  console.error('[ERROR NO OPERACIONAL]', err);
  return res.status(500).json({ success: false, message: 'Error interno del servidor' });
};
```

### auth.js — JWT + validar ACTIVE

```js
// src/middlewares/auth.js
const jwt = require('jsonwebtoken');
const AppError = require('../utils/AppError');

module.exports = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer '))
    return next(new AppError('Token requerido', 401, 'UNAUTHENTICATED'));
  try {
    req.user = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
    // req.user contiene: { id, email, role, status }
    if (req.user.status !== 'ACTIVE')
      return next(new AppError('Usuario inactivo o suspendido', 403, 'USER_INACTIVE'));
    next();
  } catch {
    next(new AppError('Token inválido o expirado', 401, 'INVALID_TOKEN'));
  }
};
```

### app.js — configuración completa

```js
// src/app.js
const express      = require('express');
const helmet       = require('helmet');
const cors         = require('cors');
const { globalLimiter } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN }));
app.use(express.json({ limit: '10kb' }));
app.use('/api/', globalLimiter);

// Rutas
app.use('/api/v1/auth',         require('./modules/administration/auth.routes'));
app.use('/api/v1/admin',        require('./modules/administration/administration.routes'));
app.use('/api/v1/frontdesk',    require('./modules/frontdesk/frontdesk.routes'));
app.use('/api/v1/housekeeping', require('./modules/housekeeping/housekeeping.routes'));
app.use('/api/v1/maintenance',  require('./modules/maintenance/maintenance.routes'));
app.use('/api/v1/food',         require('./modules/foodbeverage/foodbeverage.routes'));
app.use('/api/v1/guests',       require('./modules/guests/guests.routes'));

app.get('/health', (_, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));
app.use((_, res) => res.status(404).json({ success: false, message: 'Ruta no encontrada' }));
app.use(errorHandler);

module.exports = app;
```

---

## 6. Plan por Fases y Tareas

### ✅ Preparación (Completada)
- [x] Conexión a Neon PostgreSQL (`src/config/db.js`, `.env`, `.env.example`, `.gitignore`).
- [x] Configuración Prisma 7 (`prisma.config.ts`, `prisma db pull`, `prisma generate`, `src/config/prisma.js`).
- [x] Instalación de `helmet`, `express-rate-limit` y `zod`.
- [x] Alta de `hotel-backend-express` skill.

---

### ✅ Fase 0 — Base Transversal, Seguridad y Utilidades (Completada)
- [x] **0.0** Limpiar carpetas vacías heredadas en `src/` (`controllers/`, `middleware/`, `models/`, `routes/`, `services/`) para dejar solo la estructura modular (`config/`, `middlewares/`, `utils/`, `modules/`).
- [x] **0.1** Agregar `JWT_SECRET`, `JWT_EXPIRES_IN` y `CORS_ORIGIN` a `.env` y `.env.example`.
- [x] **0.2** Crear `src/utils/AppError.js`, `src/utils/asyncHandler.js` y `src/utils/apiResponse.js`.
- [x] **0.3** Crear `src/utils/folio.js` con `calcularSaldo(prisma, reservationId)` usando `prisma.account_charges.aggregate` y `prisma.payments.aggregate` filtrando `status = 'APPLIED'`.
- [x] **0.4** Crear `src/middlewares/validate.js` con `try/catch` explícito → `next(err)`.
- [x] **0.5** Crear `src/middlewares/errorHandler.js` manejando: `AppError`, `ZodError` (422), Prisma `P2002` (409), `P2025` (404), pg `23505` (409) y `500`.
- [x] **0.6** Crear `src/middlewares/rateLimiter.js` exportando:
  - `globalLimiter`: 300 req / 15 min para `/api/`.
  - `authLimiter`: 10 req / 15 min para `/api/v1/auth/login`.
  - `guestLimiter`: 5 req / hora para `/api/v1/guests/register`.
- [x] **0.7** Crear `src/app.js` completo (ver Sección 5), conectar `index.js` → `src/app.js` y limpiar carpetas vacías heredadas (`src/controllers`, `src/middleware`, `src/models`, `src/routes`, `src/services`).

---

### ✅ Fase 1 — Administración, Autenticación y RBAC (Completada)

> **Nota de roles reales:** la tabla `roles` en la base de datos usa nombres en inglés:
> `ADMIN`, `RECEPTIONIST`, `HOUSEKEEPING`, `WAITER`, `MAINTENANCE`. El mapeo semántico
> del plan se centraliza en `src/utils/roles.js` (ej. `GERENTE → ADMIN`). Usar siempre esas
> constantes en `authorize(...)` y validaciones; no hardcodear los nombres del plan.

- [x] **1.1** Crear `src/middlewares/auth.js`: verifica JWT, valida `req.user.status === 'ACTIVE'`, adjunta `req.user = { id, email, role, status }`.
- [x] **1.2** Crear `src/middlewares/authorize.js`: `authorize(...roles)` compara `req.user.role` contra los roles permitidos.
- [x] **1.3** Crear módulo `administration`:
   - `administration.schema.js`: schemas Zod para login, crear usuario, actualizar usuario, updatePrice, reportes.
   - `administration.repository.js`: queries Prisma sobre `roles`, `users`, `rooms`, `payments`, `account_charges`.
   - `administration.service.js`: lógica de negocio (hash bcrypt ≥ 12 rondas, exclusión de `password_hash` en respuestas, soft-delete `status = INACTIVE`).
   - `administration.controller.js` + `auth.routes.js` + `administration.routes.js`.
- [x] **1.4** Implementar `POST /api/v1/auth/login`:
  - Buscar usuario por `email`.
  - Rechazar si `status !== 'ACTIVE'`.
  - Comparar con `bcrypt.compare`.
  - Actualizar `last_login = now()`.
  - Firmar JWT con `{ id, email, role, status }` y `JWT_EXPIRES_IN`.
  - Rate limit estricto (`authLimiter`).
- [x] **1.5** Implementar CRUD de `users` (solo `GERENTE`):
  - `POST /api/v1/admin/users`: hashear contraseña, verificar `role_id` existente.
  - `GET /api/v1/admin/users`: listar excluyendo `password_hash`.
  - `PATCH /api/v1/admin/users/:id`: actualizar `shift` (`MORNING`·`AFTERNOON`·`NIGHT`), `role_id`, `status` (`ACTIVE`·`INACTIVE`·`SUSPENDED`).
  - `DELETE /api/v1/admin/users/:id`: soft-delete → `status = INACTIVE`.
- [x] **1.6** Implementar `GET /api/v1/admin/roles` y `PATCH /api/v1/admin/rooms/:id/price` (actualiza `base_price`; no afecta reservas existentes).
- [x] **1.7** Implementar reportes (solo `GERENTE`):
  - `GET /api/v1/admin/reports/revenue?from=&to=`: total ingresos en rango.
  - `GET /api/v1/admin/reports/revenue/by-department`: agrupar `account_charges` por `module_origin` (`ROOM`·`ROOM_SERVICE`·`FRONT_DESK`·`WEB`) con `Σ amount` y conteo.

---

### ✅ Fase 2 — Recepción, Clientes, Reservas y Folios (Completada)
- [x] **2.1** Crear módulo `frontdesk` (`schema`, `repository`, `service`, `controller`, `routes`).
- [x] **2.2** Implementar gestión de `clients` (listar, crear y editar; roles: `GERENTE`, `RECEPCIONISTA`):
  - Validar unicidad de `email` y `document_number`.
  - `document_type`: solo `CI` o `PASSPORT`.
  - Búsqueda por nombre, email o documento.
- [x] **2.3** Implementar `GET /api/v1/frontdesk/rooms/available?from=&to=&capacity=`:
  - Excluir habitaciones con `occupancy_status = MAINTENANCE`.
  - Excluir habitaciones con reservas activas (`PENDING`·`CONFIRMED`·`CHECKED_IN`) que se solapen con el rango de fechas.
  - SQL de solapamiento: `scheduled_checkin < $checkout AND scheduled_checkout > $checkin`.
- [x] **2.4** Implementar creación/confirmación de reserva (`POST /api/v1/frontdesk/reservations`, roles: `GERENTE`, `RECEPCIONISTA`):
  - Rechazar si `occupancy_status = MAINTENANCE` (el resto de estados físicos se validan en el check-in).
  - Verificar solapamiento de fechas.
  - Crear la reserva dentro de `prisma.$transaction` para evitar condiciones de carrera.
  - Generar `reservation_code` único.
  - Congelar `nightly_rate_applied = rooms.base_price` en ese momento.
  - Generar `digital_key_code` (UUID).
  - Status inicial: `CONFIRMED`.
- [x] **2.5** Implementar **Check-In** (`PATCH /api/v1/frontdesk/reservations/:id/checkin`) en `prisma.$transaction`:
  - Exigir `reservations.status = CONFIRMED`.
  - Validar `rooms.occupancy_status = FREE` **Y** `rooms.housekeeping_status IN (CLEAN, INSPECTED)` (mensajes de error separados).
  - Registrar `actual_checkin = now()`.
  - Cambiar `reservations.status = CHECKED_IN`.
  - Cambiar `rooms.occupancy_status = OCCUPIED`.
  - Crear `account_charges` con `module_origin = ROOM` por hospedaje.
- [x] **2.6** Implementar registro de pagos (`POST /api/v1/frontdesk/payments`, roles: `GERENTE`, `RECEPCIONISTA`):
  - Validar reserva `CHECKED_IN` con `account_status = OPEN`.
  - `payment_method`: `CARD`·`CASH`·`TRANSFER`.
  - `status`: `APPLIED` por defecto.
  - Usar `folio.js` para retornar saldo actualizado.
- [x] **2.7** Implementar **Check-Out** (`PATCH /api/v1/frontdesk/reservations/:id/checkout`) en `prisma.$transaction`:
  - Exigir `reservations.status = CHECKED_IN`.
  - Calcular saldo con `folio.js`; rechazar si `saldo > 0` (error `409` con saldo pendiente).
  - `reservations.status = CHECKED_OUT`.
  - `reservations.account_status = CLOSED_PAID`.
  - `reservations.actual_checkout = now()`.
  - `reservations.invoice_uuid = crypto.randomUUID()`.
  - `rooms.occupancy_status = FREE`.
  - `rooms.housekeeping_status = DIRTY`.
  - Crear tarea `operational_tasks` con `module_type = HOUSEKEEPING`, `status = PENDING`.

---

### ✅ Fase 3 — Housekeeping (Limpieza) (Completada)
- [x] **3.1** Crear módulo `housekeeping` (`schema`, `repository`, `service`, `controller`, `routes`).
- [x] **3.2** Implementar `GET /api/v1/housekeeping/rooms` filtrable por `housekeeping_status` y `floor`.
- [x] **3.3** Implementar máquina de estados de limpieza (`PATCH /api/v1/housekeeping/rooms/:id/status`):

  | Transición | Rol autorizado |
  |---|---|
  | `DIRTY` → `IN_PROGRESS` | `CAMARERA` |
  | `IN_PROGRESS` → `CLEAN` | `CAMARERA` |
  | `CLEAN` → `INSPECTED` | `GERENTE`, `RECEPCIONISTA` |
  | Cualquier → `DIRTY` | Sistema (automático en check-out) |

  - Validar que la transición sea válida según el estado actual.
  - Validar que el rol del usuario pueda realizar esa transición.
  - Errores separados: `INVALID_TRANSITION` y `FORBIDDEN_TRANSITION`.

- [x] **3.4** Implementar gestión de tareas `HOUSEKEEPING` en `operational_tasks`:
  - `GET /api/v1/housekeeping/tasks` (filtros: `status`, `assigned_staff_id`, `room_id`).
  - `POST /api/v1/housekeeping/tasks` (crea con `module_type = HOUSEKEEPING`, `status = PENDING`).
  - `PATCH /api/v1/housekeeping/tasks/:id/status` (avanza estado y sincroniza `rooms.housekeeping_status`).

---

### ✅ Fase 4 — Mantenimiento (Completada)
- [x] **4.1** Crear módulo `maintenance` (`schema`, `repository`, `service`, `controller`, `routes`).
- [x] **4.2** Implementar apertura de tickets (`POST /api/v1/maintenance/tasks`, roles: `GERENTE`, `TECNICO`, `RECEPCIONISTA`):
  - `module_type = MAINTENANCE`.
  - `priority`: `URGENT`·`HIGH`·`MEDIUM`·`LOW`·`PREVENTIVE`.
  - `checklist`: JSON array de pasos.
  - `photo_url`: ruta en `uploads/`.
  - **Solo si** `rooms.occupancy_status = FREE` → cambiar a `MAINTENANCE`.
  - Si `occupancy_status = OCCUPIED` → solo registrar ticket, NO cambiar estado.
- [x] **4.3** Implementar flujo de atención (`PATCH /api/v1/maintenance/tasks/:id/status`):
  ```
  PENDING → IN_PROGRESS → RESOLVED → CLOSED
  ```
  - Al marcar `CLOSED`: `rooms.occupancy_status = FREE`, `rooms.housekeeping_status = DIRTY` (en transacción, si la habitación estaba en `MAINTENANCE`).
- [x] **4.4** Implementar listado y filtrado de tickets (`GET /api/v1/maintenance/tasks?status=&priority=&room_id=`).

---

### ✅ Fase 5 — Alimentos y Bebidas (Food & Beverage) (Completada)
- [x] **5.1** Crear módulo `foodbeverage` (`schema`, `repository`, `service`, `controller`, `routes`).
- [x] **5.2** Implementar CRUD de `menu_items` (roles: `GERENTE`, `MESERO`):
  - Campos: `name`, `category`, `price`, `stock`.
  - `GET /api/v1/food/menu` público o con auth de huésped; filtro `stock > 0` para disponibles.
- [x] **5.3** Implementar `POST /api/v1/food/orders` en `prisma.$transaction` (roles: `GERENTE`, `MESERO`):
  - Validar reserva `CHECKED_IN` con `account_status = OPEN`.
  - Para cada ítem: verificar `stock >= quantity`; lanzar `AppError` indicando el ítem con `INSUFFICIENT_STOCK`.
  - Descontar `stock` en `menu_items`.
  - Congelar `unit_price` en `room_service_items`.
  - Crear `room_service_orders` con `status = SENT_TO_KITCHEN`.
- [x] **5.4** Implementar transición de estados (`PATCH /api/v1/food/orders/:id/status`):
  - Validar transición según `room_service_status_enum`:
    ```
    SENT_TO_KITCHEN → PREPARING → ON_THE_WAY → DELIVERED
    ```
  - Al marcar `DELIVERED`: crear `account_charges` con `module_origin = ROOM_SERVICE` automáticamente en la misma transacción.

---

### ✅ Fase 6 — Portal de Huéspedes (Completada)
- [x] **6.1** Crear módulo `guests` (`schema`, `repository`, `service`, `controller`, `routes`) con `guestLimiter` en registro y login.
- [x] **6.2** Implementar registro y login de huésped:
  - *Nota de schema:* `clients` actualmente no tiene `password_hash`; autenticar mediante `users` (rol `HUESPED`, vinculado por `email` a `clients`) o agregar `password_hash` a `clients` en Neon antes de implementar este punto.
  - `POST /api/v1/guests/register`: hashear contraseña, validar unicidad de `email` y `document_number`.
  - `POST /api/v1/guests/login`: misma lógica que auth de staff pero para huésped (`HUESPED`).
  - **Aislamiento estricto:** `client_id` siempre resuelto desde el JWT, nunca del body o params.
- [x] **6.3** Implementar `GET /api/v1/guests/me` y `PATCH /api/v1/guests/me` (solo datos propios).
- [x] **6.4** Implementar creación de reserva web (`POST /api/v1/guests/reservations`):
  - Status inicial: `PENDING`.
  - Como `room_id` y `nightly_rate_applied` son obligatorios en `reservations`, seleccionar una habitación disponible (`room_id`), congelar `nightly_rate_applied = rooms.base_price` y generar `reservation_code`.
  - Campos: `room_id`, `scheduled_checkin`, `scheduled_checkout`.
  - Recepción luego confirma (`CONFIRMED`) y genera `digital_key_code` (Fase 2.4).
- [x] **6.5** Implementar `GET /api/v1/guests/reservations/me` y folio propio.
- [x] **6.6** Implementar solicitudes de servicio extra (`POST /api/v1/guests/requests`):
  - Validar que la reserva pertenece al huésped autenticado.
  - Validar `reservations.status = CHECKED_IN`.
  - Crear `operational_tasks` con `module_type = GUEST_REQUEST`, `status = PENDING`.

---

### ✅ Fase 7 — Verificación Final y Cierre (Completada)
- [x] **7.1** Verificar sintaxis (`node --check src/**/*.js`) y arranque limpio (`node index.js`).
- [x] **7.2** Probar endpoints críticos de cada módulo:
  - Validaciones Zod retornan `422` con campo `errors[]`.
  - Auth ausente retorna `401`; rol incorrecto retorna `403`.
  - Reglas de negocio violadas retornan `409` con `code` descriptivo.
  - Transacciones no dejan datos parciales en Neon si fallan.
- [x] **7.3** Verificar que `password_hash` no aparece en ninguna respuesta de la API.
- [x] **7.4** Ejecutar `npm audit --omit=dev` y resolver vulnerabilidades críticas/altas.
- [x] **7.5** Revisar variables de entorno: `.env.example` tiene todas las claves sin valores reales.

---

## 7. Variables de Entorno Requeridas

```env
# .env.example
DATABASE_URL=postgresql://user:password@host/dbname?sslmode=require
JWT_SECRET=cambia_esto_por_un_secreto_largo_y_aleatorio
JWT_EXPIRES_IN=8h
CORS_ORIGIN=http://localhost:5173
PORT=3000
```

---

## 8. Checklist de Calidad por Endpoint

Antes de marcar cualquier tarea como completada, verificar:

- [ ] Ruta limpia (sin lógica de negocio ni queries)
- [ ] Middleware `auth` presente en rutas protegidas
- [ ] Middleware `authorize(...roles)` con roles correctos
- [ ] Esquema Zod aplicado con `validate(schema)`
- [ ] Lógica de negocio en el **service**, queries en el **repository**
- [ ] Operaciones multi-tabla en `prisma.$transaction`
- [ ] Errores lanzados con `new AppError(mensaje, status, code)` en español
- [ ] Respuesta con `apiResponse.success()` / `created()` / `noContent()`
- [ ] Enums usando los valores reales del schema (Sección 3)
- [ ] `password_hash` nunca en respuesta

---

## 9. Mapa Completo de Rutas (Endpoints por Módulo)

Prefijo base de la API: `/api/v1` (y `GET /health` en la raíz).

| Módulo | Método | Ruta | Roles permitidos |
|---|---|---|---|
| **Auth** | `POST` | `/api/v1/auth/login` | Público (`authLimiter`) |
| **Admin** | `GET` | `/api/v1/admin/roles` | `GERENTE` |
| **Admin** | `GET` | `/api/v1/admin/users` | `GERENTE` |
| **Admin** | `POST` | `/api/v1/admin/users` | `GERENTE` |
| **Admin** | `PATCH` | `/api/v1/admin/users/:id` | `GERENTE` |
| **Admin** | `DELETE` | `/api/v1/admin/users/:id` | `GERENTE` |
| **Admin** | `PATCH` | `/api/v1/admin/rooms/:id/price` | `GERENTE` |
| **Admin** | `GET` | `/api/v1/admin/reports/revenue` | `GERENTE` |
| **Admin** | `GET` | `/api/v1/admin/reports/revenue/by-department` | `GERENTE` |
| **FrontDesk** | `GET` | `/api/v1/frontdesk/clients` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `POST` | `/api/v1/frontdesk/clients` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `PATCH` | `/api/v1/frontdesk/clients/:id` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `GET` | `/api/v1/frontdesk/rooms/available` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `POST` | `/api/v1/frontdesk/reservations` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `PATCH` | `/api/v1/frontdesk/reservations/:id/confirm` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `PATCH` | `/api/v1/frontdesk/reservations/:id/checkin` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `PATCH` | `/api/v1/frontdesk/reservations/:id/checkout` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `PATCH` | `/api/v1/frontdesk/reservations/:id/cancel` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `POST` | `/api/v1/frontdesk/charges` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `POST` | `/api/v1/frontdesk/payments` | `GERENTE`, `RECEPCIONISTA` |
| **FrontDesk** | `GET` | `/api/v1/frontdesk/reservations/:id/folio` | `GERENTE`, `RECEPCIONISTA` |
| **Housekeeping** | `GET` | `/api/v1/housekeeping/rooms` | `GERENTE`, `RECEPCIONISTA`, `CAMARERA` |
| **Housekeeping** | `PATCH` | `/api/v1/housekeeping/rooms/:id/status` | `GERENTE`, `RECEPCIONISTA`, `CAMARERA` |
| **Housekeeping** | `GET` | `/api/v1/housekeeping/tasks` | `GERENTE`, `RECEPCIONISTA`, `CAMARERA` |
| **Housekeeping** | `POST` | `/api/v1/housekeeping/tasks` | `GERENTE`, `RECEPCIONISTA` |
| **Housekeeping** | `PATCH` | `/api/v1/housekeeping/tasks/:id/status` | `GERENTE`, `RECEPCIONISTA`, `CAMARERA` |
| **Maintenance** | `GET` | `/api/v1/maintenance/tasks` | `GERENTE`, `TECNICO`, `RECEPCIONISTA` |
| **Maintenance** | `POST` | `/api/v1/maintenance/tasks` | `GERENTE`, `TECNICO`, `RECEPCIONISTA` |
| **Maintenance** | `PATCH` | `/api/v1/maintenance/tasks/:id/status` | `GERENTE`, `TECNICO` |
| **Food & Beverage** | `GET` | `/api/v1/food/menu` | Público / Auth |
| **Food & Beverage** | `POST` | `/api/v1/food/menu` | `GERENTE`, `MESERO` |
| **Food & Beverage** | `PATCH` | `/api/v1/food/menu/:id` | `GERENTE`, `MESERO` |
| **Food & Beverage** | `GET` | `/api/v1/food/orders` | `GERENTE`, `MESERO` |
| **Food & Beverage** | `POST` | `/api/v1/food/orders` | `GERENTE`, `MESERO` |
| **Food & Beverage** | `PATCH` | `/api/v1/food/orders/:id/status` | `GERENTE`, `MESERO` |
| **Guests** | `POST` | `/api/v1/guests/register` | Público (`guestLimiter`) |
| **Guests** | `POST` | `/api/v1/guests/login` | Público (`authLimiter`) |
| **Guests** | `GET` | `/api/v1/guests/me` | `HUESPED` |
| **Guests** | `PATCH` | `/api/v1/guests/me` | `HUESPED` |
| **Guests** | `POST` | `/api/v1/guests/reservations` | `HUESPED` |
| **Guests** | `GET` | `/api/v1/guests/reservations/me` | `HUESPED` |
| **Guests** | `POST` | `/api/v1/guests/requests` | `HUESPED` |
