---
name: nodejs-backend
description: Node.js backend patterns for this Express 5 + Prisma 7 CommonJS API. Use when adding routes, middleware, validation, auth, or database access.
---

# Node.js Backend (Express 5 + Prisma 7)

## When to use

- Adding or changing REST endpoints in this API.
- Adding middleware (auth, validation, error handling, logging).
- Querying the database through the shared Prisma client or `pg` pool.
- Structuring new features into routes, services, and middleware.

## Project conventions

- **Module system:** CommonJS (`require` / `module.exports`). Do not introduce ESM or TypeScript.
- **Entrypoint:** `index.js` boots Express, applies global middleware, mounts routes, and starts the server.
- **Shared Prisma client:** `src/config/prisma.js` exports a single `PrismaClient` using the `@prisma/adapter-pg` adapter. Always reuse it.
- **Raw SQL pool:** `src/config/db.js` exports the `pg` `Pool`, a `query` helper, and `testConnection()`.
- **Environment:** `dotenv` is loaded in `index.js` and `src/config/db.js`. `DATABASE_URL` is required and validated at startup.
- **Existing dependencies:** `express`, `prisma`, `@prisma/client`, `@prisma/adapter-pg`, `pg`, `bcrypt`, `jsonwebtoken`, `cors`, `dotenv`.
- **Logs and messages:** keep user-facing log/error messages in Spanish to match the existing codebase.

## Project structure

```
index.js                  # Express entrypoint
src/
├── config/
│   ├── db.js             # pg Pool + testConnection
│   └── prisma.js         # shared PrismaClient
├── routes/               # Express Routers (create as needed)
├── middleware/           # auth, validation, error handling
└── services/             # business logic and Prisma queries
prisma/schema.prisma      # data model (generated from DB)
```

## Routing

Create one router per resource and mount it from `index.js`.

```js
// src/routes/rooms.js
const { Router } = require('express');
const prisma = require('../config/prisma');

const router = Router();

router.get('/', async (_req, res, next) => {
  try {
    const rooms = await prisma.rooms.findMany({
      orderBy: { number: 'asc' },
      select: {
        id: true,
        number: true,
        floor: true,
        category_name: true,
        base_price: true,
        occupancy_status: true,
        housekeeping_status: true,
      },
    });
    res.json({ data: rooms });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Identificador inválido' });
    }

    const room = await prisma.rooms.findUnique({ where: { id } });
    if (!room) {
      return res.status(404).json({ error: 'Habitación no encontrada' });
    }

    res.json({ data: room });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
```

Mount it in `index.js`:

```js
const roomsRouter = require('./src/routes/rooms');
app.use('/api/rooms', roomsRouter);
```

## Middleware

### Error handling

Register a single error handler after all routes.

```js
// src/middleware/errorHandler.js
function errorHandler(err, _req, res, _next) {
  const statusCode = err.statusCode || 500;
  console.error('Error no controlado:', err);
  res.status(statusCode).json({
    error: statusCode === 500 ? 'Error interno del servidor' : err.message,
  });
}

module.exports = { errorHandler };
```

```js
// index.js (after route mounting)
const { errorHandler } = require('./src/middleware/errorHandler');
app.use(errorHandler);
```

### Authentication (JWT)

Reuse the installed `jsonwebtoken`; never hardcode the secret.

```js
// src/middleware/auth.js
const jwt = require('jsonwebtoken');

function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');

  if (!token) {
    return res.status(401).json({ error: 'Token no proporcionado' });
  }

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (_error) {
    res.status(401).json({ error: 'Token inválido' });
  }
}

module.exports = { authenticate };
```

## Request validation

Validate manually by default; the project does not depend on a validation library. Add Zod only if the team agrees to a new dependency.

```js
function parsePositiveInt(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

router.get('/:id', (req, res, next) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) {
    return res.status(400).json({ error: 'Identificador inválido' });
  }
  next();
});
```

When validating bodies, reject unknown or missing required fields explicitly and return `400` with a clear message.

## Database access

- Reuse the shared client from `src/config/prisma.js`; do not create `new PrismaClient()` per request.
- Use `select` to avoid returning sensitive fields such as `password_hash`.
- Use `Decimal` values (`base_price`, `amount`, etc.) as strings or convert deliberately; do not rely on floating-point math for money.
- Prefer `prisma` for model access and `src/config/db.js` `query()` for raw SQL.

```js
const prisma = require('../config/prisma');

async function findUserByEmail(email) {
  return prisma.users.findUnique({
    where: { email },
    select: { id: true, email: true, first_name: true, last_name: true, role_id: true },
  });
}
```

## Pagination pattern

```js
const page = Math.max(Number(req.query.page) || 1, 1);
const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
const offset = (page - 1) * limit;

const [data, total] = await Promise.all([
  prisma.reservations.findMany({ take: limit, skip: offset }),
  prisma.reservations.count(),
]);

res.json({ data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
```

## Configuration and security

- Validate required environment variables at startup (already done for `DATABASE_URL`).
- Keep `cors()` scoped to trusted origins in production instead of allowing all origins.
- Never log secrets, tokens, or password hashes.
- Never commit `.env`; keep it in `.gitignore`.
- Hash passwords with `bcrypt` before storing them.

## Testing

No test runner is configured yet. If tests are added, use Vitest + Supertest and point `DATABASE_URL` at a disposable test database. Do not run tests against production data.

## Avoid

- Adding new dependencies without confirmation.
- Introducing TypeScript, ESM, Fastify, Drizzle, or other stacks that do not match this project.
- Creating multiple Prisma clients or opening ad-hoc pools.
- Returning `password_hash` or other sensitive columns in API responses.
