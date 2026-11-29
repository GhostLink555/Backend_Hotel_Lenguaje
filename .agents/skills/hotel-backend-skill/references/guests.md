# Módulo 6 — Portal de Huéspedes (Guests)

## Responsabilidades
- Registro y perfil del huésped
- Consulta de disponibilidad y creación de reservas online (quedan en PENDING)
- Solicitudes de servicios extra (toallas, tours, etc.)

## Tablas involucradas
- `clients` — perfil del huésped
- `reservations` — reservas con status inicial `PENDING`
- `operational_tasks` — solicitudes extra con `module_type = 'GUEST_REQUEST'`

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/api/v1/guests/register` | Crear perfil de huésped |
| POST | `/api/v1/guests/login` | Login del huésped |
| GET | `/api/v1/guests/me` | Ver perfil propio |
| PATCH | `/api/v1/guests/me` | Actualizar preferencias |
| GET | `/api/v1/guests/rooms/available` | Consultar disponibilidad (público) |
| POST | `/api/v1/guests/reservations` | Crear reserva (queda PENDING) |
| GET | `/api/v1/guests/reservations/me` | Ver mis reservas |
| POST | `/api/v1/guests/requests` | Crear solicitud de servicio extra |
| GET | `/api/v1/guests/requests/me` | Ver mis solicitudes |

---

## Diferencia clave con Recepción

| Aspecto | Portal Huéspedes | Recepción |
|---------|-----------------|-----------|
| Status inicial | `PENDING` | `CONFIRMED` |
| Asigna habitación | No (elige tipo/preferencia) | Sí (habitación específica) |
| Congela precio | No | Sí (`nightly_rate_applied`) |
| Genera llave digital | No | Sí |

La recepción confirma las reservas `PENDING` del portal asignando habitación, precio y llave.

---

## Esquemas Zod

```js
const registerGuestSchema = z.object({
  body: z.object({
    name:         z.string().min(2).max(100),
    email:        z.string().email(),
    password:     z.string().min(8),
    phone:        z.string().regex(/^\+?[\d\s\-]{7,15}$/).optional(),
    preferences:  z.string().max(500).optional(),
    nationality:  z.string().max(60).optional(),
  }),
});

const createGuestReservationSchema = z.object({
  body: z.object({
    check_in_date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    check_out_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    room_type:      z.enum(['SINGLE', 'DOUBLE', 'SUITE', 'FAMILY']).optional(),
    adults:         z.number().int().min(1).max(6),
    children:       z.number().int().min(0).max(4).default(0),
    special_requests: z.string().max(500).optional(),
  }).refine((d) => new Date(d.check_out_date) > new Date(d.check_in_date), {
    message: 'check_out_date debe ser posterior a check_in_date',
  }),
});

const createGuestRequestSchema = z.object({
  body: z.object({
    reservation_id: z.number().int().positive(),
    description:    z.string().min(5).max(300),
    priority:       z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  }),
});
```

---

## Lógica de negocio

### Crear reserva desde el portal

```js
// guests.service.js
exports.createReservation = async (data, clientId) => {
  // La reserva queda PENDING: sin habitación asignada, sin precio congelado
  return repo.createPendingReservation({
    client_id:        clientId,
    check_in_date:    data.check_in_date,
    check_out_date:   data.check_out_date,
    room_type:        data.room_type,
    adults:           data.adults,
    children:         data.children,
    special_requests: data.special_requests,
    status:           'PENDING',
  });
};
```

### Solicitud de servicio extra (GUEST_REQUEST)

```js
exports.createGuestRequest = async (data, clientId) => {
  // Verificar que la reserva pertenece al huésped
  const reservation = await repo.findReservationByIdAndClient(data.reservation_id, clientId);
  if (!reservation) throw new AppError('Reserva no encontrada', 404);
  if (reservation.status !== 'CHECKED_IN')
    throw new AppError('Solo puedes hacer solicitudes durante tu estadía', 409);

  return repo.createTask({
    reservation_id:    data.reservation_id,
    room_id:           reservation.room_id,
    description:       data.description,
    priority:          data.priority,
    status:            'PENDING',
    module_type:       'GUEST_REQUEST',
    requested_by_client_id: clientId,
  });
};
```

---

## Seguridad: aislamiento de datos del huésped

Un huésped autenticado **solo puede ver/modificar sus propios datos**.
Usar siempre `clientId` del token JWT, nunca el del body:

```js
// guests.controller.js
exports.getMyReservations = asyncHandler(async (req, res) => {
  // req.user.id viene del JWT, NO de req.body o req.params
  const reservations = await service.getReservationsByClient(req.user.id);
  success(res, reservations);
});
```

```js
// En el repository, siempre filtrar por client_id
exports.getReservationsByClient = (clientId) =>
  db.query(
    'SELECT * FROM reservations WHERE client_id = $1 ORDER BY created_at DESC',
    [clientId]
  ).then(r => r.rows);
```

---

## Rate limiting especial para registro y login de huéspedes

```js
// guests.routes.js
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5 });   // 5/hora
const loginLimiter    = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });  // 10/15 min
router.post('/register', registerLimiter, validate(registerGuestSchema), ctrl.register);
router.post('/login',    loginLimiter,    validate(loginSchema),         ctrl.login);
```
