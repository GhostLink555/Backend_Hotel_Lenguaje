# Módulo 2 — Recepción (Front Desk)

## Responsabilidades
- Registrar y gestionar huéspedes (`clients`)
- Crear, confirmar, hacer check-in y check-out de reservas
- Consultar disponibilidad de habitaciones
- Registrar pagos en mostrador

## Tablas involucradas
- `clients` — datos de huéspedes
- `reservations` — reservas con toda su metadata
- `rooms` — disponibilidad (occupation_status, housekeeping_status)
- `payments` — cobros en mostrador

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/v1/frontdesk/rooms/available` | Listar habitaciones libres e inspeccionadas |
| GET | `/api/v1/frontdesk/clients` | Buscar/listar huéspedes |
| POST | `/api/v1/frontdesk/clients` | Registrar nuevo huésped |
| GET | `/api/v1/frontdesk/reservations` | Listar reservas (filtros: fecha, status) |
| POST | `/api/v1/frontdesk/reservations` | Crear y confirmar reserva |
| PATCH | `/api/v1/frontdesk/reservations/:id/checkin` | Hacer check-in |
| PATCH | `/api/v1/frontdesk/reservations/:id/checkout` | Hacer check-out y cerrar cuenta |
| POST | `/api/v1/frontdesk/payments` | Registrar pago |

---

## Esquemas Zod

```js
const { z } = require('zod');

const createReservationSchema = z.object({
  body: z.object({
    client_id:      z.number().int().positive(),
    room_id:        z.number().int().positive(),
    check_in_date:  z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    check_out_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  }).refine((d) => new Date(d.check_out_date) > new Date(d.check_in_date), {
    message: 'check_out_date debe ser posterior a check_in_date',
    path: ['check_out_date'],
  }),
});

const createPaymentSchema = z.object({
  body: z.object({
    reservation_id: z.number().int().positive(),
    amount:         z.number().positive(),
    method:         z.enum(['CASH', 'CREDIT_CARD', 'DEBIT_CARD', 'TRANSFER']),
  }),
});
```

---

## Lógica de negocio

### Verificación de disponibilidad
Una habitación está disponible si:
1. `occupation_status = 'FREE'`
2. `housekeeping_status = 'INSPECTED'`
3. No tiene reservas en el rango de fechas solicitado (sin solapamiento)

```js
// frontdesk.service.js — verificar disponibilidad con fechas
exports.checkAvailability = async (room_id, check_in, check_out) => {
  const conflict = await repo.findOverlappingReservation(room_id, check_in, check_out);
  if (conflict) throw new AppError('Habitación ya reservada en ese período', 409, 'DATE_CONFLICT');
};
```

```sql
-- SQL para detectar solapamiento de fechas
SELECT id FROM reservations
WHERE room_id = $1
  AND status NOT IN ('CANCELLED', 'CHECKED_OUT')
  AND check_in_date  < $3   -- check_out solicitado
  AND check_out_date > $2   -- check_in solicitado
LIMIT 1;
```

### Creación/Confirmación de reserva
```js
exports.createReservation = async (data) => {
  // 1. Validar habitación
  const room = await repo.findRoomById(data.room_id);
  if (!room) throw new AppError('Habitación no encontrada', 404, 'ROOM_NOT_FOUND');
  if (room.occupation_status !== 'FREE' || room.housekeeping_status !== 'INSPECTED')
    throw new AppError('Habitación no disponible', 409, 'ROOM_NOT_AVAILABLE');

  // 2. Verificar solapamiento de fechas
  await exports.checkAvailability(data.room_id, data.check_in_date, data.check_out_date);

  // 3. Congelar precio actual (no usar base_price en el futuro)
  const nightly_rate_applied = room.base_price;

  // 4. Crear reserva en estado CONFIRMED
  return repo.createReservation({ ...data, nightly_rate_applied, status: 'CONFIRMED' });
};
```

### Check-In
```js
exports.checkIn = async (reservation_id) => {
  const res = await repo.findReservationById(reservation_id);
  if (!res) throw new AppError('Reserva no encontrada', 404);
  if (res.status !== 'CONFIRMED')
    throw new AppError('La reserva debe estar CONFIRMED para hacer check-in', 409, 'INVALID_STATUS');

  // Actualizar reserva y habitación en transacción
  await repo.checkIn(reservation_id, res.room_id);
  return repo.findReservationById(reservation_id);
};
```

```js
// frontdesk.repository.js
exports.checkIn = async (reservation_id, room_id) => {
  await db.query('BEGIN');
  try {
    await db.query(
      `UPDATE reservations SET status='CHECKED_IN', check_in_actual=NOW() WHERE id=$1`,
      [reservation_id]
    );
    await db.query(
      `UPDATE rooms SET occupation_status='OCCUPIED' WHERE id=$1`,
      [room_id]
    );
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
};
```

### Check-Out
El check-out debe:
1. Sumar todos los `account_charges` pendientes de la reserva.
2. Crear el pago final en `payments`.
3. Cambiar `reservation.status` a `CHECKED_OUT`.
4. Cambiar `rooms.occupation_status` a `FREE`.
5. Cambiar `rooms.housekeeping_status` a `DIRTY` (para que Housekeeping lo limpie).
6. Marcar `account_charges` como `PAID`.

```js
exports.checkOut = async (reservation_id) => {
  const res = await repo.findReservationById(reservation_id);
  if (res.status !== 'CHECKED_IN')
    throw new AppError('Solo se puede hacer check-out de reservas CHECKED_IN', 409);

  // Calcular noches × tarifa congelada
  const nights = dateDiffDays(res.check_in_actual, new Date());
  const roomTotal = nights * parseFloat(res.nightly_rate_applied);

  // Sumar cargos pendientes
  const charges = await repo.findPendingCharges(reservation_id);
  const chargesTotal = charges.reduce((acc, c) => acc + parseFloat(c.amount), 0);

  const totalAmount = roomTotal + chargesTotal;

  await repo.checkOut(reservation_id, res.room_id, totalAmount);
  return { reservation_id, totalAmount, nights, charges };
};
```
