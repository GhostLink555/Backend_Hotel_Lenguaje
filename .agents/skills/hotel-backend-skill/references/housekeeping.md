# Módulo 3 — Housekeeping (Habitaciones)

## Responsabilidades
- Actualizar el estado de limpieza de las habitaciones
- Asignar y gestionar tareas de limpieza al personal

## Tablas involucradas
- `rooms` — campo `housekeeping_status`
- `operational_tasks` — tareas con `module_type = 'HOUSEKEEPING'`

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/v1/housekeeping/rooms` | Ver estado de limpieza de todas las habitaciones |
| PATCH | `/api/v1/housekeeping/rooms/:id/status` | Cambiar housekeeping_status |
| GET | `/api/v1/housekeeping/tasks` | Listar tareas asignadas al staff |
| POST | `/api/v1/housekeeping/tasks` | Crear tarea de limpieza |
| PATCH | `/api/v1/housekeeping/tasks/:id/status` | Actualizar estado de tarea |

---

## Transiciones de estado válidas

```
DIRTY → CLEANING → CLEAN → INSPECTED
```

| Transición | Rol autorizado |
|------------|----------------|
| DIRTY → CLEANING | CAMARERA |
| CLEANING → CLEAN | CAMARERA |
| CLEAN → INSPECTED | GERENTE, RECEPCIONISTA |
| Cualquier → DIRTY | Sistema (automático en check-out) |

```js
// housekeeping.service.js
const TRANSITIONS = {
  DIRTY:      ['CLEANING'],
  CLEANING:   ['CLEAN'],
  CLEAN:      ['INSPECTED'],
  INSPECTED:  [],
};
const ROLE_TRANSITIONS = {
  CAMARERA:         ['CLEANING', 'CLEAN'],
  GERENTE:          ['INSPECTED'],
  RECEPCIONISTA:    ['INSPECTED'],
};

exports.updateHousekeepingStatus = async (room_id, newStatus, userRole) => {
  const room = await repo.findRoomById(room_id);
  if (!room) throw new AppError('Habitación no encontrada', 404);

  const allowed = TRANSITIONS[room.housekeeping_status] || [];
  if (!allowed.includes(newStatus))
    throw new AppError(
      `No se puede cambiar de ${room.housekeeping_status} a ${newStatus}`,
      409, 'INVALID_TRANSITION'
    );

  const roleAllowed = ROLE_TRANSITIONS[userRole] || [];
  if (!roleAllowed.includes(newStatus))
    throw new AppError('Tu rol no puede realizar esta transición', 403, 'FORBIDDEN_TRANSITION');

  return repo.updateHousekeepingStatus(room_id, newStatus);
};
```

---

## Tareas de limpieza (operational_tasks)

```js
// Esquema Zod para crear tarea
const createHousekeepingTaskSchema = z.object({
  body: z.object({
    room_id:          z.number().int().positive(),
    assigned_staff_id:z.number().int().positive(),
    description:      z.string().min(5).max(300),
    priority:         z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
  }),
});
```

```sql
-- Al crear una tarea siempre incluir module_type
INSERT INTO operational_tasks
  (room_id, assigned_staff_id, description, priority, status, module_type)
VALUES ($1, $2, $3, $4, 'PENDING', 'HOUSEKEEPING')
RETURNING *;
```
