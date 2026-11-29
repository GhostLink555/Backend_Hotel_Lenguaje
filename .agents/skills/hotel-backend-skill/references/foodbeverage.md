# Módulo 5 — Alimentos & Bebidas (Food & Beverage / Room Service)

## Responsabilidades
- Gestionar el catálogo de menú con control de stock
- Procesar pedidos de room service
- Registrar cargos automáticos a la cuenta del huésped

## Tablas involucradas
- `menu_items` — catálogo con precio y stock
- `room_service_orders` — cabecera del pedido
- `room_service_items` — líneas del pedido
- `account_charges` — cargo automático al hacer entrega (`origin = 'ROOM_SERVICE'`)

---

## Endpoints principales

| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/v1/food/menu` | Listar menú (público para huéspedes) |
| POST | `/api/v1/food/menu` | Crear ítem (GERENTE, MESERO) |
| PATCH | `/api/v1/food/menu/:id` | Actualizar ítem/precio/stock |
| POST | `/api/v1/food/orders` | Crear pedido de room service |
| GET | `/api/v1/food/orders` | Listar pedidos (filtros: status, room) |
| PATCH | `/api/v1/food/orders/:id/status` | Avanzar estado del pedido |

---

## Esquemas Zod

```js
const createOrderSchema = z.object({
  body: z.object({
    reservation_id: z.number().int().positive(),
    items: z.array(z.object({
      menu_item_id: z.number().int().positive(),
      quantity:     z.number().int().min(1).max(20),
    })).min(1),
    notes: z.string().max(300).optional(),
  }),
});

const updateOrderStatusSchema = z.object({
  params: z.object({ id: z.coerce.number().int().positive() }),
  body: z.object({
    status: z.enum(['PREPARING', 'ON_THE_WAY', 'DELIVERED', 'CANCELLED']),
  }),
});
```

---

## Lógica de negocio

### Crear pedido
1. Verificar que la reserva exista y esté en `CHECKED_IN`.
2. Para cada ítem, verificar stock suficiente.
3. Calcular total del pedido.
4. Crear `room_service_orders` + `room_service_items` en transacción.
5. Descontar stock de `menu_items`.

```js
// foodbeverage.service.js
exports.createOrder = async (data) => {
  const reservation = await repo.findReservationById(data.reservation_id);
  if (!reservation) throw new AppError('Reserva no encontrada', 404);
  if (reservation.status !== 'CHECKED_IN')
    throw new AppError('Solo huéspedes con check-in activo pueden pedir room service', 409, 'NOT_CHECKED_IN');

  // Validar stock y calcular total
  const enrichedItems = [];
  let total = 0;
  for (const item of data.items) {
    const menuItem = await repo.findMenuItemById(item.menu_item_id);
    if (!menuItem) throw new AppError(`Ítem ${item.menu_item_id} no encontrado`, 404);
    if (menuItem.stock < item.quantity)
      throw new AppError(`Stock insuficiente para: ${menuItem.name}`, 409, 'INSUFFICIENT_STOCK');
    enrichedItems.push({ ...item, unit_price: menuItem.price, menuItem });
    total += menuItem.price * item.quantity;
  }

  return repo.createOrderWithItems(data, enrichedItems, total);
};
```

```js
// foodbeverage.repository.js
exports.createOrderWithItems = async (data, enrichedItems, total) => {
  await db.query('BEGIN');
  try {
    // 1. Crear orden
    const { rows: [order] } = await db.query(
      `INSERT INTO room_service_orders (reservation_id, waiter_id, status, total, notes)
       VALUES ($1, $2, 'PENDING', $3, $4) RETURNING *`,
      [data.reservation_id, data.waiter_id, total, data.notes]
    );
    // 2. Crear ítems
    for (const item of enrichedItems) {
      await db.query(
        `INSERT INTO room_service_items (order_id, menu_item_id, quantity, unit_price)
         VALUES ($1, $2, $3, $4)`,
        [order.id, item.menu_item_id, item.quantity, item.unit_price]
      );
      // 3. Descontar stock
      await db.query(
        `UPDATE menu_items SET stock = stock - $1 WHERE id = $2`,
        [item.quantity, item.menu_item_id]
      );
    }
    await db.query('COMMIT');
    return order;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
};
```

### Actualizar estado: flujo de entrega

```
PENDING → PREPARING → ON_THE_WAY → DELIVERED
        ↘ CANCELLED
```

**Al marcar como `DELIVERED`**, crear automáticamente el `account_charge`:

```js
exports.updateOrderStatus = async (order_id, newStatus) => {
  const order = await repo.findOrderById(order_id);
  if (!order) throw new AppError('Pedido no encontrado', 404);

  const validTransitions = {
    PENDING:    ['PREPARING', 'CANCELLED'],
    PREPARING:  ['ON_THE_WAY', 'CANCELLED'],
    ON_THE_WAY: ['DELIVERED'],
    DELIVERED:  [],
    CANCELLED:  [],
  };

  if (!validTransitions[order.status]?.includes(newStatus))
    throw new AppError(`Transición inválida: ${order.status} → ${newStatus}`, 409, 'INVALID_TRANSITION');

  await repo.updateOrderStatus(order_id, newStatus);

  // Cargo automático al entregar
  if (newStatus === 'DELIVERED') {
    await repo.createAccountCharge({
      reservation_id: order.reservation_id,
      amount:         order.total,
      origin:         'ROOM_SERVICE',
      description:    `Room Service Pedido #${order_id}`,
      order_id,
      status:         'PENDING',   // se pagará en check-out
    });
  }

  return repo.findOrderById(order_id);
};
```

---

## Regla de stock
- El stock se descuenta al **crear** el pedido (reserva el inventario).
- Si el pedido se **cancela**, el stock se **devuelve**:
  ```sql
  UPDATE menu_items SET stock = stock + $1 WHERE id = $2;
  ```
- Nunca permitir stock negativo (`stock >= 0` como constraint en BD).
