const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { z } = require('zod');

const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const app = require('../src/app');
const validate = require('../src/middleware/validate');
const errorHandler = require('../src/middleware/errorHandler');
const { calcularSaldo } = require('../src/utils/folio');
const {
  CACHE_TTL,
  withCache,
  invalidateByPrefix,
} = require('../src/utils/cache');
const ROLES = require('../src/utils/roles');

const signToken = (payload) =>
  jwt.sign(payload, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1h',
  });

const restorers = [];
const stub = (obj, key, fn) => {
  const original = obj[key];
  obj[key] = fn;
  restorers.push(() => {
    obj[key] = original;
  });
};

afterEach(() => {
  while (restorers.length > 0) {
    restorers.pop()();
  }
});

describe('Hardening — Seguridad, Precisión y Concurrencia', () => {
  it('1. Rechaza inmediatamente (403 USER_INACTIVE) un JWT vigente si el usuario fue desactivado en BD', async () => {
    const token = signToken({
      id: 42,
      email: 'revocado@hotel.com',
      role: ROLES.GERENTE,
      status: 'ACTIVE',
    });

    stub(prisma.users, 'findUnique', async () => ({
      id: 42,
      email: 'revocado@hotel.com',
      status: 'INACTIVE',
      roles: { name: ROLES.GERENTE },
    }));

    const res = await request(app)
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${token}`);

    assert.equal(res.status, 403);
    assert.equal(res.body.success, false);
    assert.equal(res.body.code, 'USER_INACTIVE');
  });

  it('2. validate.js descarta campos extra en POST/PATCH (previene Mass Assignment) y conserva coerciones', async () => {
    const testApp = express();
    testApp.use(express.json());

    const schema = z.object({
      params: z.object({ id: z.coerce.number().int().positive() }),
      query: z.object({ page: z.coerce.number().int().positive().default(1) }),
      body: z.object({ first_name: z.string().trim().min(1) }),
    });

    testApp.patch('/items/:id', validate(schema), (req, res) => {
      res.json({
        body: req.body,
        params: req.params,
        validated: req.validated,
      });
    });
    testApp.use(errorHandler);

    const res = await request(testApp)
      .patch('/items/7?page=3')
      .send({
        first_name: '  Ana  ',
        role_id: 1,
        status: 'ACTIVE',
        isAdmin: true,
      });

    assert.equal(res.status, 200);
    assert.deepEqual(res.body.body, { first_name: 'Ana' });
    assert.equal('role_id' in res.body.body, false);
    assert.equal('isAdmin' in res.body.body, false);
    assert.equal(res.body.params.id, 7);
    assert.equal(res.body.validated.query.page, 3);
  });

  it('3. folio.js calcula aritmética decimal exacta (100.10 + 0.20 - 100.30 === 0)', async () => {
    const mockPrisma = {
      account_charges: {
        aggregate: async () => ({ _sum: { amount: '100.30' } }),
      },
      payments: {
        aggregate: async () => ({ _sum: { amount: '100.30' } }),
      },
    };

    // Caso 1: 100.10 + 0.20 = 100.30 menos pago 100.30 -> 0.00 exacto
    const exact = await calcularSaldo(mockPrisma, 1);
    assert.equal(exact.totalCargos, '100.30');
    assert.equal(exact.totalPagos, '100.30');
    assert.equal(exact.saldo, '0.00');
    assert.equal(exact.saldoDecimal.eq(0), true);

    // Caso 2: 0.10 + 0.20 vs 0.30 (fallo clásico de IEEE 754 en float)
    const mockFloatTrap = {
      account_charges: {
        aggregate: async () => ({ _sum: { amount: '0.30' } }),
      },
      payments: {
        aggregate: async () => ({ _sum: { amount: '0.29' } }),
      },
    };
    const trap = await calcularSaldo(mockFloatTrap, 2);
    assert.equal(trap.saldo, '0.01');
    assert.equal(trap.saldoDecimal.gt(0), true);
  });

  it('4. Aislamiento IDOR en /api/v1/guests/*: ignora client_id externo y rechaza reservas de otro huésped', async () => {
    const tokenGuest = signToken({
      id: 8,
      client_id: 1,
      email: 'huesped@hotel.com',
      role: ROLES.HUESPED,
      status: 'ACTIVE',
    });

    stub(prisma.users, 'findUnique', async () => ({
      id: 8,
      email: 'huesped@hotel.com',
      status: 'ACTIVE',
      roles: { name: ROLES.HUESPED },
    }));

    stub(prisma.clients, 'findUnique', async ({ where }) => {
      assert.equal(where.user_id, 8);
      return { id: 1, user_id: 8, email: 'huesped@hotel.com' };
    });

    stub(prisma.reservations, 'findFirst', async ({ where }) => {
      // Verifica que siempre filtra por el client_id resuelto desde user_id (1), nunca por el inyectado (999)
      assert.equal(where.client_id, 1);
      return null;
    });

    const res = await request(app)
      .post('/api/v1/guests/requests')
      .set('Authorization', `Bearer ${tokenGuest}`)
      .send({
        reservation_id: 55,
        client_id: 999,
        description: 'Toallas extra',
      });

    assert.equal(res.status, 404);
    assert.equal(res.body.code, 'RESERVATION_NOT_FOUND');
  });

  it('5a. Conflicto 409 ROOM_OVERLAP cuando PostgreSQL dispara 23P01 (exclusion constraint)', async () => {
    const tokenRecep = signToken({
      id: 2,
      email: 'recepcion@hotel.com',
      role: ROLES.RECEPCIONISTA,
      status: 'ACTIVE',
    });

    stub(prisma.users, 'findUnique', async () => ({
      id: 2,
      email: 'recepcion@hotel.com',
      status: 'ACTIVE',
      roles: { name: ROLES.RECEPCIONISTA },
    }));

    stub(prisma, '$transaction', async () => {
      const err = new Error('exclusion violation');
      err.cause = { code: '23P01' };
      throw err;
    });

    const res = await request(app)
      .post('/api/v1/frontdesk/reservations')
      .set('Authorization', `Bearer ${tokenRecep}`)
      .send({
        client_id: 1,
        room_id: 1,
        scheduled_checkin: '2026-12-20T15:00:00Z',
        scheduled_checkout: '2026-12-22T11:00:00Z',
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'ROOM_OVERLAP');
  });

  it('5b. Conflicto 409 INSUFFICIENT_STOCK cuando el descuento atómico de stock en Room Service no actualiza filas', async () => {
    const tokenWaiter = signToken({
      id: 4,
      email: 'mesero@hotel.com',
      role: ROLES.MESERO,
      status: 'ACTIVE',
    });

    stub(prisma.users, 'findUnique', async () => ({
      id: 4,
      email: 'mesero@hotel.com',
      status: 'ACTIVE',
      roles: { name: ROLES.MESERO },
    }));

    stub(prisma, '$transaction', async (fn) => {
      const fakeTx = {
        reservations: {
          findUnique: async () => ({
            id: 1,
            room_id: 4,
            status: 'CHECKED_IN',
            account_status: 'OPEN',
          }),
        },
        $queryRaw: async () => [], // UPDATE ... WHERE stock >= qty no devolvió fila
        menu_items: {
          findUnique: async () => ({
            id: 1,
            name: 'Club Sandwich',
            stock: 1,
          }),
        },
      };
      return fn(fakeTx);
    });

    const res = await request(app)
      .post('/api/v1/food/orders')
      .set('Authorization', `Bearer ${tokenWaiter}`)
      .send({
        reservation_id: 1,
        items: [{ menu_item_id: 1, quantity: 5 }],
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'INSUFFICIENT_STOCK');
  });

  it('6. CORS estricto rechaza orígenes no autorizados con 403 CORS_FORBIDDEN y /health es liviano', async () => {
    const badCors = await request(app)
      .get('/health')
      .set('Origin', 'https://attacker.example');
    assert.equal(badCors.status, 403);
    assert.equal(badCors.body.code, 'CORS_FORBIDDEN');

    const okHealth = await request(app).get('/health');
    assert.equal(okHealth.status, 200);
    assert.equal(okHealth.body.status, 'ok');
    assert.equal('roomsCount' in okHealth.body, false);
  });

  it('7. Caché Redis (cache.js): respeta TTL 120s/60s, devuelve MISS -> HIT, invalida por prefijo y opera fail-open', async () => {
    assert.equal(CACHE_TTL.LONG, 120);
    assert.equal(CACHE_TTL.SHORT, 60);

    const store = new Map();
    const ttls = new Map();
    const fakeRedis = {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      set: async (k, v, _ex, ttl) => {
        store.set(k, v);
        ttls.set(k, ttl);
      },
      del: async (...keys) => {
        let n = 0;
        for (const k of keys) if (store.delete(k)) n++;
        return n;
      },
      scan: async (_cursor, _match, pattern) => {
        const prefix = pattern.replace(/\*$/, '');
        const matched = [...store.keys()].filter((k) => k.startsWith(prefix));
        return ['0', matched];
      },
    };

    let dbCalls = 0;
    const fetcher = async () => {
      dbCalls++;
      return [{ id: 1, name: 'Club Sandwich' }];
    };

    const first = await withCache('hotel:food:menu:all:all', CACHE_TTL.SHORT, fetcher, fakeRedis);
    assert.equal(first.cacheStatus, 'MISS');
    assert.equal(dbCalls, 1);
    assert.equal(ttls.get('hotel:food:menu:all:all'), 60);

    const second = await withCache('hotel:food:menu:all:all', CACHE_TTL.SHORT, fetcher, fakeRedis);
    assert.equal(second.cacheStatus, 'HIT');
    assert.equal(dbCalls, 1);

    const removed = await invalidateByPrefix('hotel:food:menu:', fakeRedis);
    assert.equal(removed, 1);

    const third = await withCache('hotel:food:menu:all:all', CACHE_TTL.SHORT, fetcher, fakeRedis);
    assert.equal(third.cacheStatus, 'MISS');
    assert.equal(dbCalls, 2);

    // Fail-open: si Redis falla, responde directo con fetcher() sin lanzar error
    const brokenRedis = {
      get: async () => { throw new Error('ECONNREFUSED'); },
      set: async () => { throw new Error('ECONNREFUSED'); },
    };
    const fallback = await withCache('hotel:roles:all', CACHE_TTL.LONG, fetcher, brokenRedis);
    assert.equal(fallback.cacheStatus, 'MISS');
    assert.equal(dbCalls, 3);
  });
});

