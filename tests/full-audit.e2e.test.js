const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');

const env = require('../src/config/env');
const app = require('../src/app');
const prisma = require('../src/config/prisma');
const { pool, testConnection } = require('../src/config/db');
const ROLES = require('../src/utils/roles');

const RUN = `e2e${Date.now().toString(36).slice(-5)}`;
const CREATED = {
  userIds: [],
  clientIds: [],
  roomIds: [],
  reservationIds: [],
  menuItemIds: [],
  orderIds: [],
  taskIds: [],
};

const tokens = {};
const ids = {};

const signStaffToken = (user) =>
  jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.roles.name,
      status: user.status,
    },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' }
  );

describe('Auditoría E2E Completa — Backend Hotel (Neon Real)', () => {
  before(async () => {
    await testConnection(3, 3000);

    // Cargar usuarios seeded para tokens de staff (sin gastar authLimiter)
    const staffUsers = await prisma.users.findMany({
      where: {
        email: {
          in: [
            'gerente@hotel.com',
            'recepcion@hotel.com',
            'camarera@hotel.com',
            'mesero@hotel.com',
            'tecnico@hotel.com',
          ],
        },
      },
      include: { roles: true },
    });

    for (const u of staffUsers) {
      tokens[u.roles.name] = signStaffToken(u);
      ids[`user_${u.roles.name}`] = u.id;
    }

    // Crear 4 habitaciones aisladas para este run
    const rClean = await prisma.rooms.create({
      data: {
        number: `E1${RUN.slice(-4)}`,
        floor: 9,
        category_name: 'E2E-Suite',
        max_capacity: 2,
        occupancy_status: 'FREE',
        housekeeping_status: 'INSPECTED',
        base_price: 100.1,
      },
    });
    const rDirty = await prisma.rooms.create({
      data: {
        number: `E2${RUN.slice(-4)}`,
        floor: 9,
        category_name: 'E2E-Std',
        max_capacity: 2,
        occupancy_status: 'FREE',
        housekeeping_status: 'DIRTY',
        base_price: 80.0,
      },
    });
    const rMaint = await prisma.rooms.create({
      data: {
        number: `E3${RUN.slice(-4)}`,
        floor: 9,
        category_name: 'E2E-Std',
        max_capacity: 2,
        occupancy_status: 'FREE',
        housekeeping_status: 'CLEAN',
        base_price: 90.0,
      },
    });
    const rWeb = await prisma.rooms.create({
      data: {
        number: `E4${RUN.slice(-4)}`,
        floor: 9,
        category_name: 'E2E-Web',
        max_capacity: 2,
        occupancy_status: 'FREE',
        housekeeping_status: 'INSPECTED',
        base_price: 150.0,
      },
    });

    ids.roomClean = rClean.id;
    ids.roomDirty = rDirty.id;
    ids.roomMaint = rMaint.id;
    ids.roomWeb = rWeb.id;
    CREATED.roomIds.push(rClean.id, rDirty.id, rMaint.id, rWeb.id);
  });

  after(async () => {
    try {
      if (CREATED.orderIds.length) {
        await prisma.room_service_items.deleteMany({
          where: { order_id: { in: CREATED.orderIds } },
        });
        await prisma.room_service_orders.deleteMany({
          where: { id: { in: CREATED.orderIds } },
        });
      }
      if (CREATED.roomIds.length || CREATED.reservationIds.length || CREATED.taskIds.length) {
        await prisma.operational_tasks.deleteMany({
          where: {
            OR: [
              ...(CREATED.taskIds.length ? [{ id: { in: CREATED.taskIds } }] : []),
              ...(CREATED.roomIds.length ? [{ room_id: { in: CREATED.roomIds } }] : []),
              ...(CREATED.reservationIds.length
                ? [{ reservation_id: { in: CREATED.reservationIds } }]
                : []),
            ],
          },
        });
      }
      if (CREATED.reservationIds.length) {
        await prisma.payments.deleteMany({
          where: { reservation_id: { in: CREATED.reservationIds } },
        });
        await prisma.account_charges.deleteMany({
          where: { reservation_id: { in: CREATED.reservationIds } },
        });
        await prisma.reservations.deleteMany({
          where: { id: { in: CREATED.reservationIds } },
        });
      }
      if (CREATED.menuItemIds.length) {
        await prisma.menu_items.deleteMany({
          where: { id: { in: CREATED.menuItemIds } },
        });
      }
      if (CREATED.clientIds.length) {
        await prisma.clients.deleteMany({
          where: { id: { in: CREATED.clientIds } },
        });
      }
      if (CREATED.roomIds.length) {
        await prisma.rooms.deleteMany({
          where: { id: { in: CREATED.roomIds } },
        });
      }
      if (CREATED.userIds.length) {
        await prisma.users.deleteMany({
          where: { id: { in: CREATED.userIds } },
        });
      }
    } finally {
      await prisma.$disconnect();
      await pool.end();
    }
  });

  // -------------------------------------------------------------------------
  // 1. TRANSVERSAL Y SEGURIDAD
  // -------------------------------------------------------------------------
  it('1. Transversal: /, /health, 404, Helmet, RateLimiter, 401/403, Zod 422, JSON 400', async () => {
    const rRoot = await request(app).get('/');
    assert.equal(rRoot.status, 200);
    assert.equal(rRoot.headers['x-content-type-options'], 'nosniff');

    const rHealth = await request(app).get('/health');
    assert.equal(rHealth.status, 200);
    assert.equal(rHealth.body.status, 'ok');
    assert.equal('roomsCount' in rHealth.body, false);

    const r404 = await request(app).get('/api/v1/no-existe-e2e');
    assert.equal(r404.status, 404);
    assert.ok(r404.headers['ratelimit-limit']);

    const rNoToken = await request(app).get('/api/v1/admin/users');
    assert.equal(rNoToken.status, 401);

    const rBadToken = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', 'Bearer token.invalido.xyz');
    assert.equal(rBadToken.status, 401);

    const expiredToken = jwt.sign(
      { id: ids[`user_${ROLES.GERENTE}`], role: ROLES.GERENTE, status: 'ACTIVE' },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '-10s' }
    );
    const rExp = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${expiredToken}`);
    assert.equal(rExp.status, 401);

    // RBAC 403 en varios módulos
    const rRbacAdmin = await request(app)
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rRbacAdmin.status, 403);

    const rRbacFood = await request(app)
      .get('/api/v1/food/orders')
      .set('Authorization', `Bearer ${tokens[ROLES.CAMARERA]}`);
    assert.equal(rRbacFood.status, 403);

    // JSON malformado -> 400
    const rBadJson = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    assert.equal(rBadJson.status, 400);
    assert.equal(rBadJson.body.code, 'INVALID_JSON');

    // Zod 422
    const rZod = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'mal', password: '' });
    assert.equal(rZod.status, 422);
    assert.ok(Array.isArray(rZod.body.errors));
  });

  // -------------------------------------------------------------------------
  // 2. MÓDULO 1 — ADMINISTRACIÓN Y AUTH
  // -------------------------------------------------------------------------
  it('2. Administración: login, roles, CRUD users, revocación inmediata, precio base y reportes', async () => {
    const rLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'gerente@hotel.com', password: 'Hotel1234!' });
    assert.equal(rLogin.status, 200);
    assert.ok(rLogin.body.data.token);
    assert.equal('password_hash' in rLogin.body.data.user, false);

    const rRoles = await request(app)
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`);
    assert.equal(rRoles.status, 200);
    const recepRole = rRoles.body.data.find((r) => r.name === ROLES.RECEPCIONISTA);
    assert.ok(recepRole);

    // Crear usuario temporal (con campo extra para probar Mass Assignment)
    const tempEmail = `${RUN}@hotel.test`;
    const rCreate = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`)
      .send({
        first_name: 'Temp',
        last_name: 'Audit',
        email: tempEmail,
        password: 'Password123!',
        role_id: recepRole.id,
        shift: 'NIGHT',
        status: 'SUSPENDED', // campo extra no permitido en createUserSchema -> debe ignorarse
      });
    assert.equal(rCreate.status, 201);
    assert.equal(rCreate.body.data.status, 'ACTIVE');
    assert.equal('password_hash' in rCreate.body.data, false);
    const tempUserId = rCreate.body.data.id;
    CREATED.userIds.push(tempUserId);

    // Login del usuario temporal
    const rTempLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: tempEmail, password: 'Password123!' });
    assert.equal(rTempLogin.status, 200);
    const tempToken = rTempLogin.body.data.token;

    // Soft-delete -> status = INACTIVE
    const rDel = await request(app)
      .delete(`/api/v1/admin/users/${tempUserId}`)
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`);
    assert.equal(rDel.status, 204);

    // Revocación inmediata con JWT aún vigente -> 403 USER_INACTIVE
    const rRevoked = await request(app)
      .get('/api/v1/frontdesk/clients')
      .set('Authorization', `Bearer ${tempToken}`);
    assert.equal(rRevoked.status, 403);
    assert.equal(rRevoked.body.code, 'USER_INACTIVE');

    // No puede desactivarse a sí mismo
    const rSelf = await request(app)
      .patch(`/api/v1/admin/users/${ids[`user_${ROLES.GERENTE}`]}`)
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`)
      .send({ status: 'INACTIVE' });
    assert.equal(rSelf.status, 409);
    assert.equal(rSelf.body.code, 'CANNOT_DEACTIVATE_SELF');

    // Reportes
    const rRev = await request(app)
      .get('/api/v1/admin/reports/revenue')
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`);
    assert.equal(rRev.status, 200);
    assert.equal(typeof rRev.body.data.total, 'number');

    const rDept = await request(app)
      .get('/api/v1/admin/reports/revenue/by-department')
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`);
    assert.equal(rDept.status, 200);
    assert.ok(Array.isArray(rDept.body.data.departments));
  });

  // -------------------------------------------------------------------------
  // 3. MÓDULO 2 — RECEPCIÓN / FRONTDESK (incl. Food & Beverage sobre estadía)
  // -------------------------------------------------------------------------
  it('3. FrontDesk + Food&Beverage: clientes, disponibilidad, reserva, tarifa congelada, check-in, room service, folio decimal y check-out', async () => {
    // Crear cliente
    const clientEmail = `cli_${RUN}@test.com`;
    const docNum = `CI-${RUN}`;
    const rCli = await request(app)
      .post('/api/v1/frontdesk/clients')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        first_name: 'María',
        last_name: 'Solís',
        email: clientEmail,
        document_type: 'CI',
        document_number: docNum,
      });
    assert.equal(rCli.status, 201);
    const clientId = rCli.body.data.id;
    CREATED.clientIds.push(clientId);

    // Duplicado -> 409
    const rDup = await request(app)
      .post('/api/v1/frontdesk/clients')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        first_name: 'María',
        last_name: 'Dup',
        email: clientEmail,
        document_type: 'CI',
        document_number: docNum,
      });
    assert.equal(rDup.status, 409);

    // document_type inválido -> 422
    const rBadDoc = await request(app)
      .post('/api/v1/frontdesk/clients')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        first_name: 'X',
        last_name: 'Y',
        email: `bad_${RUN}@test.com`,
        document_type: 'DNI',
        document_number: `X-${RUN}`,
      });
    assert.equal(rBadDoc.status, 422);

    // Fecha pasada -> 422
    const rPastDate = await request(app)
      .post('/api/v1/frontdesk/reservations')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        client_id: clientId,
        room_id: ids.roomClean,
        scheduled_checkin: '2020-01-10T15:00:00Z',
        scheduled_checkout: '2020-01-11T11:00:00Z',
      });
    assert.equal(rPastDate.status, 422);

    // Reservar a futuro en habitación hoy DIRTY -> 201 (sí permite reservar a futuro), pero Check-In -> 409 ROOM_NOT_CLEAN
    const rDirtyBook = await request(app)
      .post('/api/v1/frontdesk/reservations')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        client_id: clientId,
        room_id: ids.roomDirty,
        scheduled_checkin: '2027-01-10T15:00:00Z',
        scheduled_checkout: '2027-01-11T11:00:00Z',
      });
    assert.equal(rDirtyBook.status, 201);
    const dirtyResId = rDirtyBook.body.data.id;
    CREATED.reservationIds.push(dirtyResId);

    const rDirtyCheckIn = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${dirtyResId}/checkin`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rDirtyCheckIn.status, 409);
    assert.equal(rDirtyCheckIn.body.code, 'ROOM_NOT_CLEAN');

    // Crear reserva válida en roomClean (base_price = 100.10, 1 noche)
    const rRes = await request(app)
      .post('/api/v1/frontdesk/reservations')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        client_id: clientId,
        room_id: ids.roomClean,
        scheduled_checkin: '2027-02-10T15:00:00Z',
        scheduled_checkout: '2027-02-11T11:00:00Z',
      });
    assert.equal(rRes.status, 201);
    const resId = rRes.body.data.id;
    CREATED.reservationIds.push(resId);
    assert.equal(Number(rRes.body.data.nightly_rate_applied), 100.1);

    // Solapamiento en mismas fechas -> 409
    const rOverlap = await request(app)
      .post('/api/v1/frontdesk/reservations')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        client_id: clientId,
        room_id: ids.roomClean,
        scheduled_checkin: '2027-02-10T16:00:00Z',
        scheduled_checkout: '2027-02-11T10:00:00Z',
      });
    assert.equal(rOverlap.status, 409);

    // Disponibilidad excluye roomClean en ese rango
    const rAvail = await request(app)
      .get('/api/v1/frontdesk/rooms/available?from=2027-02-10T16:00:00Z&to=2027-02-11T10:00:00Z')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rAvail.status, 200);
    assert.equal(
      rAvail.body.data.some((r) => r.id === ids.roomClean),
      false
    );

    // Cambiar base_price de roomClean a 250 -> NO debe alterar nightly_rate_applied (100.10)
    const rPrice = await request(app)
      .patch(`/api/v1/admin/rooms/${ids.roomClean}/price`)
      .set('Authorization', `Bearer ${tokens[ROLES.GERENTE]}`)
      .send({ base_price: 250.0 });
    assert.equal(rPrice.status, 200);
    const checkRes = await prisma.reservations.findUnique({ where: { id: resId } });
    assert.equal(Number(checkRes.nightly_rate_applied), 100.1);

    // Check-In -> OCCUPIED + cargo ROOM de 100.10
    const rIn = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${resId}/checkin`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rIn.status, 200);
    assert.equal(rIn.body.data.status, 'CHECKED_IN');

    // Mantenimiento en habitación OCCUPIED -> crea ticket SIN cambiar occupancy_status
    const rMaintOcc = await request(app)
      .post('/api/v1/maintenance/tasks')
      .set('Authorization', `Bearer ${tokens[ROLES.TECNICO]}`)
      .send({
        room_id: ids.roomClean,
        priority: 'HIGH',
        description: 'Foco parpadeando en habitación ocupada',
      });
    assert.equal(rMaintOcc.status, 201);
    CREATED.taskIds.push(rMaintOcc.body.data.id);
    const roomStillOcc = await prisma.rooms.findUnique({ where: { id: ids.roomClean } });
    assert.equal(roomStillOcc.occupancy_status, 'OCCUPIED');

    // Cargo extra de 0.20 (total esperado: 100.10 + 0.20 = 100.30)
    const rCharge = await request(app)
      .post('/api/v1/frontdesk/charges')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({
        reservation_id: resId,
        concept: 'Botella de agua',
        amount: 0.2,
        module_origin: 'FRONT_DESK',
      });
    assert.equal(rCharge.status, 201);
    assert.equal(rCharge.body.data.folio.saldo, '100.30');

    // --- Módulo 5: Food & Beverage sobre esta estadía CHECKED_IN ---
    const rItem1 = await request(app)
      .post('/api/v1/food/menu')
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({ name: `Sándwich ${RUN}`, category: 'Comida', price: 10.0, stock: 5 });
    assert.equal(rItem1.status, 201);
    const item1Id = rItem1.body.data.id;

    const rItem2 = await request(app)
      .post('/api/v1/food/menu')
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({ name: `Jugo ${RUN}`, category: 'Bebida', price: 5.0, stock: 1 });
    assert.equal(rItem2.status, 201);
    const item2Id = rItem2.body.data.id;
    CREATED.menuItemIds.push(item1Id, item2Id);

    // Pedido que falla en ítem 2 (pide 3 cuando hay 1) -> 409 + rollback de ítem 1
    const rFailOrder = await request(app)
      .post('/api/v1/food/orders')
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({
        reservation_id: resId,
        items: [
          { menu_item_id: item1Id, quantity: 2 },
          { menu_item_id: item2Id, quantity: 3 },
        ],
      });
    assert.equal(rFailOrder.status, 409);
    assert.equal(rFailOrder.body.code, 'INSUFFICIENT_STOCK');
    const item1AfterRollback = await prisma.menu_items.findUnique({ where: { id: item1Id } });
    assert.equal(item1AfterRollback.stock, 5, 'El rollback debe preservar el stock del ítem 1');

    // Pedido exitoso (1x item1 = 10.00) y luego CANCELLED -> devuelve stock a 5
    const rCancelOrder = await request(app)
      .post('/api/v1/food/orders')
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({ reservation_id: resId, items: [{ menu_item_id: item1Id, quantity: 1 }] });
    assert.equal(rCancelOrder.status, 201);
    const cancelOrderId = rCancelOrder.body.data.id;
    CREATED.orderIds.push(cancelOrderId);

    const rDoCancel = await request(app)
      .patch(`/api/v1/food/orders/${cancelOrderId}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({ status: 'CANCELLED' });
    assert.equal(rDoCancel.status, 200);
    const item1Restored = await prisma.menu_items.findUnique({ where: { id: item1Id } });
    assert.equal(item1Restored.stock, 5);

    // Pedido exitoso que completa flujo hasta DELIVERED (+10.00 -> saldo 110.30)
    const rOrder = await request(app)
      .post('/api/v1/food/orders')
      .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
      .send({ reservation_id: resId, items: [{ menu_item_id: item1Id, quantity: 1 }] });
    assert.equal(rOrder.status, 201);
    const orderId = rOrder.body.data.id;
    CREATED.orderIds.push(orderId);

    // Check-Out con pedido Room Service en curso -> 409 ACTIVE_ROOM_SERVICE_ORDERS
    const rOutActiveOrder = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${resId}/checkout`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rOutActiveOrder.status, 409);
    assert.equal(rOutActiveOrder.body.code, 'ACTIVE_ROOM_SERVICE_ORDERS');

    for (const st of ['PREPARING', 'ON_THE_WAY', 'DELIVERED']) {
      const rStep = await request(app)
        .patch(`/api/v1/food/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${tokens[ROLES.MESERO]}`)
        .send({ status: st });
      assert.equal(rStep.status, 200);
    }

    // Check-Out con saldo pendiente (110.30) -> 409 PENDING_BALANCE
    const rOutFail = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${resId}/checkout`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rOutFail.status, 409);
    assert.equal(rOutFail.body.code, 'PENDING_BALANCE');

    // Sobrepago -> 409 OVERPAYMENT_NOT_ALLOWED
    const rOverpay = await request(app)
      .post('/api/v1/frontdesk/payments')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({ reservation_id: resId, amount: 500, payment_method: 'CARD' });
    assert.equal(rOverpay.status, 409);
    assert.equal(rOverpay.body.code, 'OVERPAYMENT_NOT_ALLOWED');

    // Pago parcial + reembolso (REFUNDED) devuelve el saldo a 110.30
    const rPartial = await request(app)
      .post('/api/v1/frontdesk/payments')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({ reservation_id: resId, amount: 50, payment_method: 'CASH' });
    assert.equal(rPartial.status, 201);
    assert.equal(rPartial.body.data.folio.saldo, '60.30');

    const rRefund = await request(app)
      .patch(`/api/v1/frontdesk/payments/${rPartial.body.data.payment.id}/refund`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rRefund.status, 200);
    assert.equal(rRefund.body.data.payment.status, 'REFUNDED');
    assert.equal(rRefund.body.data.folio.saldo, '110.30');

    // Pago exacto de 110.30
    const rPay = await request(app)
      .post('/api/v1/frontdesk/payments')
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({ reservation_id: resId, amount: 110.3, payment_method: 'CARD' });
    assert.equal(rPay.status, 201);
    assert.equal(rPay.body.data.folio.saldo, '0.00');

    // Check-Out exitoso -> CLOSED_PAID, invoice_uuid, FREE+DIRTY, tarea HOUSEKEEPING
    const rOutOk = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${resId}/checkout`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rOutOk.status, 200);
    assert.equal(rOutOk.body.data.status, 'CHECKED_OUT');
    assert.equal(rOutOk.body.data.account_status, 'CLOSED_PAID');
    assert.ok(rOutOk.body.data.invoice_uuid);

    const roomAfterOut = await prisma.rooms.findUnique({ where: { id: ids.roomClean } });
    assert.equal(roomAfterOut.occupancy_status, 'FREE');
    assert.equal(roomAfterOut.housekeeping_status, 'DIRTY');

    const hkTask = await prisma.operational_tasks.findFirst({
      where: { reservation_id: resId, module_type: 'HOUSEKEEPING' },
    });
    assert.ok(hkTask);
    CREATED.taskIds.push(hkTask.id);
  });

  // -------------------------------------------------------------------------
  // 4. MÓDULO 3 — HOUSEKEEPING
  // -------------------------------------------------------------------------
  it('4. Housekeeping: máquina de estados, INVALID_TRANSITION, FORBIDDEN_TRANSITION y sync de tareas', async () => {
    // Salto inválido DIRTY -> CLEAN => 409 INVALID_TRANSITION
    const rJump = await request(app)
      .patch(`/api/v1/housekeeping/rooms/${ids.roomDirty}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.CAMARERA]}`)
      .send({ housekeeping_status: 'CLEAN' });
    assert.equal(rJump.status, 409);
    assert.equal(rJump.body.code, 'INVALID_TRANSITION');

    // Rol incorrecto DIRTY -> IN_PROGRESS con RECEPCIONISTA => 403 FORBIDDEN_TRANSITION
    const rForb = await request(app)
      .patch(`/api/v1/housekeeping/rooms/${ids.roomDirty}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({ housekeeping_status: 'IN_PROGRESS' });
    assert.equal(rForb.status, 403);
    assert.equal(rForb.body.code, 'FORBIDDEN_TRANSITION');

    // Flujo completo DIRTY -> IN_PROGRESS -> CLEAN (CAMARERA) -> INSPECTED (RECEPCIONISTA)
    const r1 = await request(app)
      .patch(`/api/v1/housekeeping/rooms/${ids.roomDirty}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.CAMARERA]}`)
      .send({ housekeeping_status: 'IN_PROGRESS' });
    assert.equal(r1.status, 200);

    const r2 = await request(app)
      .patch(`/api/v1/housekeeping/rooms/${ids.roomDirty}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.CAMARERA]}`)
      .send({ housekeeping_status: 'CLEAN' });
    assert.equal(r2.status, 200);

    const r3 = await request(app)
      .patch(`/api/v1/housekeeping/rooms/${ids.roomDirty}/status`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`)
      .send({ housekeeping_status: 'INSPECTED' });
    assert.equal(r3.status, 200);
    assert.equal(r3.body.data.housekeeping_status, 'INSPECTED');
  });

  // -------------------------------------------------------------------------
  // 5. MÓDULO 4 — MANTENIMIENTO
  // -------------------------------------------------------------------------
  it('5. Mantenimiento: FREE -> MAINTENANCE, no libera si hay otro ticket abierto, libera a FREE + DIRTY al cerrar último', async () => {
    const rOpen1 = await request(app)
      .post('/api/v1/maintenance/tasks')
      .set('Authorization', `Bearer ${tokens[ROLES.TECNICO]}`)
      .send({
        room_id: ids.roomMaint,
        priority: 'URGENT',
        description: 'Fuga de tubería E2E',
        checklist: ['Cerrar paso', 'Sellar'],
      });
    assert.equal(rOpen1.status, 201);
    const taskId1 = rOpen1.body.data.id;
    CREATED.taskIds.push(taskId1);

    const rOpen2 = await request(app)
      .post('/api/v1/maintenance/tasks')
      .set('Authorization', `Bearer ${tokens[ROLES.TECNICO]}`)
      .send({
        room_id: ids.roomMaint,
        priority: 'HIGH',
        description: 'Aire acondicionado E2E',
      });
    assert.equal(rOpen2.status, 201);
    const taskId2 = rOpen2.body.data.id;
    CREATED.taskIds.push(taskId2);

    const roomBlocked = await prisma.rooms.findUnique({ where: { id: ids.roomMaint } });
    assert.equal(roomBlocked.occupancy_status, 'MAINTENANCE');

    // Cerrar ticket 1 -> habitación debe seguir en MAINTENANCE porque ticket 2 sigue abierto
    for (const st of ['IN_PROGRESS', 'RESOLVED', 'CLOSED']) {
      const rStep = await request(app)
        .patch(`/api/v1/maintenance/tasks/${taskId1}/status`)
        .set('Authorization', `Bearer ${tokens[ROLES.TECNICO]}`)
        .send({ status: st });
      assert.equal(rStep.status, 200);
    }
    const roomStillMaint = await prisma.rooms.findUnique({ where: { id: ids.roomMaint } });
    assert.equal(roomStillMaint.occupancy_status, 'MAINTENANCE');

    // Cerrar ticket 2 -> ahora sí libera a FREE + DIRTY
    for (const st of ['IN_PROGRESS', 'RESOLVED', 'CLOSED']) {
      const rStep = await request(app)
        .patch(`/api/v1/maintenance/tasks/${taskId2}/status`)
        .set('Authorization', `Bearer ${tokens[ROLES.TECNICO]}`)
        .send({ status: st });
      assert.equal(rStep.status, 200);
    }

    const roomReleased = await prisma.rooms.findUnique({ where: { id: ids.roomMaint } });
    assert.equal(roomReleased.occupancy_status, 'FREE');
    assert.equal(roomReleased.housekeeping_status, 'DIRTY');
  });

  // -------------------------------------------------------------------------
  // 6. MÓDULO 6 — PORTAL DE HUÉSPEDES (incl. IDOR y GUEST_REQUEST)
  // -------------------------------------------------------------------------
  it('6. Portal de Huéspedes: register, me, reserva PENDING con TTL, aislamiento IDOR y GUEST_REQUEST', async () => {
    const emailA = `ga_${RUN}@test.com`;
    const emailB = `gb_${RUN}@test.com`;

    const rRegA = await request(app)
      .post('/api/v1/guests/register')
      .send({
        first_name: 'GuestA',
        last_name: 'Test',
        email: emailA,
        password: 'GuestPassword123!',
        document_type: 'CI',
        document_number: `GA-${RUN}`,
      });
    assert.equal(rRegA.status, 201);
    const tokenA = rRegA.body.data.token;
    const clientA = rRegA.body.data.guest;
    assert.ok(clientA.user_id, 'clients.user_id debe quedar enlazado');
    CREATED.clientIds.push(clientA.id);
    CREATED.userIds.push(clientA.user_id);

    const rRegB = await request(app)
      .post('/api/v1/guests/register')
      .send({
        first_name: 'GuestB',
        last_name: 'Test',
        email: emailB,
        password: 'GuestPassword123!',
        document_type: 'PASSPORT',
        document_number: `GB-${RUN}`,
      });
    assert.equal(rRegB.status, 201);
    const tokenB = rRegB.body.data.token;
    const clientB = rRegB.body.data.guest;
    CREATED.clientIds.push(clientB.id);
    CREATED.userIds.push(clientB.user_id);

    // GET /me y PATCH /me
    const rMe = await request(app)
      .get('/api/v1/guests/me')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(rMe.status, 200);
    assert.equal(rMe.body.data.email, emailA);

    // Reserva web PENDING con expires_at
    const rWebRes = await request(app)
      .post('/api/v1/guests/reservations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        room_id: ids.roomWeb,
        scheduled_checkin: '2027-03-10T15:00:00Z',
        scheduled_checkout: '2027-03-12T11:00:00Z',
      });
    assert.equal(rWebRes.status, 201);
    assert.equal(rWebRes.body.data.status, 'PENDING');
    assert.ok(rWebRes.body.data.expires_at);
    const webResId = rWebRes.body.data.id;
    CREATED.reservationIds.push(webResId);

    // GUEST_REQUEST sobre reserva PENDING -> 409 RESERVATION_NOT_ACTIVE
    const rReqPending = await request(app)
      .post('/api/v1/guests/requests')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reservation_id: webResId, description: 'Cuna extra' });
    assert.equal(rReqPending.status, 409);
    assert.equal(rReqPending.body.code, 'RESERVATION_NOT_ACTIVE');

    // Aislamiento IDOR: GuestB intenta solicitar sobre reserva de GuestA -> 404
    const rIdor = await request(app)
      .post('/api/v1/guests/requests')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ reservation_id: webResId, description: 'Intento IDOR' });
    assert.equal(rIdor.status, 404);
    assert.equal(rIdor.body.code, 'RESERVATION_NOT_FOUND');

    // Confirmar + Check-in de la reserva web y probar GUEST_REQUEST exitoso
    const rConf = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${webResId}/confirm`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rConf.status, 200);

    const rWebIn = await request(app)
      .patch(`/api/v1/frontdesk/reservations/${webResId}/checkin`)
      .set('Authorization', `Bearer ${tokens[ROLES.RECEPCIONISTA]}`);
    assert.equal(rWebIn.status, 200);

    const rReqOk = await request(app)
      .post('/api/v1/guests/requests')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reservation_id: webResId, description: 'Almohadas hipoalergénicas' });
    assert.equal(rReqOk.status, 201);
    CREATED.taskIds.push(rReqOk.body.data.id);

    // GET /guests/reservations/me con folio y paginación
    const rMyRes = await request(app)
      .get('/api/v1/guests/reservations/me')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(rMyRes.status, 200);
    assert.equal(rMyRes.body.data.length, 1);
    assert.ok(rMyRes.body.data[0].folio);
    assert.ok(rMyRes.body.pagination);
  });
});

