# Módulo 4 — Mantenimiento

## Responsabilidades
- Registrar tickets de avería/reparación
- Bloquear habitaciones en mantenimiento
- Asignar técnicos y llevar seguimiento

## Tablas involucradas
- `operational_tasks` — tickets con `module_type = 'MAINTENANCE'`
- `rooms` — `occupation_status = 'MAINTENANCE'` durante reparación

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/v1/maintenance/tasks` | Listar tickets (filtros: status, priority) |
| POST | `/api/v1/maintenance/tasks` | Crear ticket de avería |
| PATCH | `/api/v1/maintenance/tasks/:id` | Actualizar estado/técnico/descripción |
| PATCH | `/api/v1/maintenance/tasks/:id/close` | Cerrar ticket (libera habitación) |

---

## Esquema Zod

```js
const createMaintenanceTaskSchema = z.object({
  body: z.object({
    room_id:           z.number().int().positive(),
    assigned_staff_id: z.number().int().positive().optional(),
    description:       z.string().min(10).max(500),
    priority:          z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  }),
});
```

---

## Lógica de negocio

### Abrir ticket
Al crear un ticket de mantenimiento para una habitación:
1. Verificar que la habitación exista.
2. Si la habitación está `OCCUPIED`, **no** bloquearla (el huésped sigue en ella, solo se anota el problema para cuando libere).
3. Si está `FREE`, cambiar `occupation_status = 'MAINTENANCE'` para que no pueda ser reservada.

```js
// maintenance.service.js
exports.createTask = async (data) => {
  const room = await repo.findRoomById(data.room_id);
  if (!room) throw new AppError('Habitación no encontrada', 404);

  // Bloquear solo si está libre
  if (room.occupation_status === 'FREE') {
    await repo.updateRoomStatus(data.room_id, 'MAINTENANCE');
  }

  return repo.createMaintenanceTask({
    ...data,
    module_type: 'MAINTENANCE',
    status: 'PENDING',
  });
};
```

### Cerrar ticket
Al cerrar el ticket:
1. Cambiar la tarea a `COMPLETED`.
2. Cambiar `rooms.occupation_status = 'FREE'`.
3. Cambiar `rooms.housekeeping_status = 'DIRTY'` (necesita limpieza post-reparación).

```js
exports.closeTask = async (task_id) => {
  const task = await repo.findTaskById(task_id);
  if (!task) throw new AppError('Tarea no encontrada', 404);
  if (task.status === 'COMPLETED')
    throw new AppError('La tarea ya está completada', 409, 'TASK_ALREADY_CLOSED');

  await repo.closeMaintenanceTask(task_id, task.room_id);
  return repo.findTaskById(task_id);
};
```

```js
// maintenance.repository.js
exports.closeMaintenanceTask = async (task_id, room_id) => {
  await db.query('BEGIN');
  try {
    await db.query(`UPDATE operational_tasks SET status='COMPLETED', updated_at=NOW() WHERE id=$1`, [task_id]);
    await db.query(`UPDATE rooms SET occupation_status='FREE', housekeeping_status='DIRTY' WHERE id=$1`, [room_id]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
};
```

---

## Estados de tarea de mantenimiento

```
PENDING → IN_PROGRESS → COMPLETED
        ↘ CANCELLED
```

| Estado | Quién puede establecerlo |
|--------|--------------------------|
| PENDING | Sistema (al crear) |
| IN_PROGRESS | TECNICO, GERENTE |
| COMPLETED | TECNICO, GERENTE (vía endpoint /close) |
| CANCELLED | GERENTE |
