# Plan de Implementación — Sistema de Login (Hotel Backend + Neon + Prisma 7)

> **Estado:** Planificación aprobada pendiente de ejecución. Este documento detalla la arquitectura y pasos para implementar la autenticación utilizando exclusivamente los recursos y dependencias ya disponibles en el proyecto.

---

## 1. Recursos disponibles en el proyecto

### 1.1 Dependencias instaladas (`package.json`)
| Paquete | Versión (`package.json`) | Rol en el login / backend |
| :--- | :--- | :--- |
| `express` | `^5.3.0` | Servidor HTTP y enrutamiento REST |
| `cors` | `^2.8.6` | Habilitación de CORS para el frontend |
| `dotenv` | `^18.0.10` | Carga de variables de entorno desde `.env` |
| `pg` | `^8.23.1` | Pool nativo de conexiones PostgreSQL hacia Neon |
| `@prisma/adapter-pg` | `^7.10.1` | Adaptador de PostgreSQL requerido por Prisma 7 |
| `@prisma/client` | `^7.10.1` | Cliente tipado generado desde `prisma/schema.prisma` |
| `bcrypt` | `^6.0.0` | Hashing y verificación segura de contraseñas |
| `jsonwebtoken` | `^9.0.3` | Firma y verificación de tokens JWT |
| `nodemon` (dev) | `^3.1.14` | Recarga automática en desarrollo (`npm run dev` / `npm.cmd run dev`) |
| `prisma` (dev) | `^7.10.1` | CLI de Prisma (`prisma generate`, introspección, migraciones) |

### 1.2 Archivos y estructura existente
- `index.js`: Ya inicializa `dotenv`, `express`, `cors`, expone `GET /health` y arranca en `process.env.PORT || 3000`. Importa:
  - `./src/config/db` (`{ testConnection }`, esperando que retorne un objeto con `now`)
  - `./src/config/prisma` (instancia de `PrismaClient`, usada en `/health` con `prisma.rooms.count()`)
- `.env`: Ya creado con `PORT`, `DATABASE_URL` (conexión pooler de Neon con `sslmode=require&channel_binding=require`), `JWT_SECRET` y `JWT_EXPIRES_IN`.
- `prisma.config.ts`: Configurado con `dotenv/config` apuntando a `prisma/schema.prisma` y `env("DATABASE_URL")`.
- `prisma/schema.prisma`: Esquema PostgreSQL completo con los modelos del hotel.
- Carpetas listas en `src/`: `config/`, `controllers/`, `middleware/`, `models/`, `routes/`, `services/`, `utils/`.

### 1.3 Esquema de base de datos relevante (`prisma/schema.prisma`)
El sistema de autenticación se apoya en los modelos **`users`** y **`roles`** ya definidos:

- **`users`**:
  - `id` (`Int`, PK autoincremental)
  - `first_name` (`VarChar(60)`)
  - `last_name` (`VarChar(60)`)
  - `email` (`String`, `@unique`, `VarChar(40)`)
  - `password_hash` (`String`, `VarChar(100)`) — compatible con hashes `bcrypt` (~60 caracteres)
  - `phone` (`VarChar(24)`, opcional)
  - `role_id` (`Int`, FK hacia `roles.id`)
  - `shift` (`shift_enum`: `MORNING` | `AFTERNOON` | `NIGHT`, opcional)
  - `status` (`user_status_enum`: `ACTIVE` | `INACTIVE` | `SUSPENDED`, default `ACTIVE`)
  - `last_login` (`DateTime?`, `Timestamptz(6)`)
  - `created_at`, `updated_at`
- **`roles`**:
  - `id` (`Int`, PK autoincremental)
  - `name` (`String`, `@unique`, `VarChar(50)`)
  - `description` (`String?`)

> **Nota de diseño:** El modelo `clients` (huéspedes) no tiene columna `password_hash`, por lo que el login aplica sobre `users` (personal/administradores del hotel con rol asignado).

---

## 2. Fases de implementación

### Fase 1 — Conexión a Neon (`src/config/`) y seguridad de entorno
1. **`src/config/db.js`**:
   - Crear un `Pool` de `pg` usando `process.env.DATABASE_URL` con SSL habilitado para Neon.
   - Implementar y exportar `pool` y `testConnection()` ejecutando `SELECT NOW() AS now` y devolviendo `result.rows[0]`.
2. **`src/config/prisma.js`**:
   - Instanciar `PrismaPg` (`@prisma/adapter-pg`) conectado al `pool` (o con `connectionString: process.env.DATABASE_URL`) y exportarlo dentro de `new PrismaClient({ adapter })`.
   - Configurar cierre limpio del pool/cliente si el proceso termina.
3. **`.env` y `.gitignore`**:
   - Reemplazar `JWT_SECRET` en `.env` por un secreto aleatorio robusto antes de usar en producción.
   - Crear `.gitignore` (si se va a versionar con Git) excluyendo `node_modules/` y `.env`, y crear `.env.example` sin credenciales reales.
4. **Verificación de Neon**:
   - Validar que `GET /health` responda `{ ok: true, database: 'connected', prisma: 'connected', roomsCount, serverTime }` contra la base de datos real en Neon.
   - Comprobar si existen registros en `roles` y `users` en Neon (si están vacíos, preparar un script seed para crear roles iniciales y un usuario administrador con `bcrypt`).

---

### Fase 2 — Utilidades de seguridad (`src/utils/`)
1. **`src/utils/password.js`**:
   - `hashPassword(plainPassword)`: genera el hash con `bcrypt.hash(plainPassword, 10)`.
   - `comparePassword(plainPassword, passwordHash)`: valida credenciales con `bcrypt.compare`.
2. **`src/utils/jwt.js`**:
   - `signAccessToken(payload)`: firma el token con `jsonwebtoken.sign` usando `process.env.JWT_SECRET` y `expiresIn: process.env.JWT_EXPIRES_IN || '8h'`.
   - `verifyAccessToken(token)`: verifica y decodifica el token con `jsonwebtoken.verify`.

---

### Fase 3 — Capa de datos y lógica de negocio (`src/models/` y `src/services/`)
1. **`src/models/userModel.js`** *(opcional si se desea separar consultas Prisma del servicio)*:
   - `findByEmailWithRole(email)`: consulta `prisma.users.findUnique` incluyendo `roles`.
   - `findByIdWithRole(id)`: consulta perfil sin exponer `password_hash`.
   - `updateLastLogin(id)`: actualiza `last_login: new Date()` al iniciar sesión con éxito.
2. **`src/services/authService.js`**:
   - **`login({ email, password })`**:
     1. Normalizar `email` (`trim().toLowerCase()`).
     2. Buscar usuario por `email` incluyendo su rol (`roles`).
     3. Si no existe, lanzar error de autenticación (`401` genérico para no filtrar existencia de correos).
     4. Validar `user.status === 'ACTIVE'`; si es `INACTIVE` o `SUSPENDED`, rechazar con `403`.
     5. Comparar `password` con `user.password_hash` usando `comparePassword`. Si no coincide, responder `401`.
     6. Actualizar `last_login` en Neon.
     7. Firmar JWT con payload mínimo: `{ sub: user.id, email: user.email, roleId: user.role_id, role: user.roles.name }`.
     8. Devolver `{ token, user }` excluyendo `password_hash`.
   - **`getProfile(userId)`**:
     - Consultar el usuario en Neon con su rol (verificando que siga `ACTIVE`) y devolver sus datos públicos (`id`, `first_name`, `last_name`, `email`, `phone`, `shift`, `status`, `last_login`, `role`).

---

### Fase 4 — Middlewares de autenticación y autorización (`src/middleware/`)
1. **`src/middleware/authMiddleware.js`**:
   - **`authenticate(req, res, next)`**:
     - Extraer el token del header `Authorization: Bearer <token>`.
     - Si falta o tiene formato inválido, responder `401`.
     - Verificar el JWT con `verifyAccessToken` (capturando `TokenExpiredError` y `JsonWebTokenError` para devolver `401`).
     - Adjuntar `req.user` con los datos decodificados (o consultar estado vigente en BD si se requiere invalidación inmediata de usuarios suspendidos).
   - **`authorizeRoles(...allowedRoles)`**:
     - Comprobar que `req.user?.role` esté incluido en `allowedRoles`; si no, responder `403`.
     - Queda listo para proteger futuros módulos del hotel (`rooms`, `reservations`, `payments`, `operational_tasks`, `room_service_orders`).

---

### Fase 5 — Controladores, rutas e integración (`src/controllers/`, `src/routes/`, `index.js`)
1. **`src/controllers/authController.js`**:
   - `login(req, res)`:
     - Validar que `email` y `password` estén presentes y no vacíos (`400` si faltan).
     - Ejecutar `authService.login` y devolver `200` con `{ ok: true, token, user }`.
   - `me(req, res)`:
     - Llamar a `authService.getProfile(req.user.sub)` y devolver `200` con `{ ok: true, user }`.
2. **`src/routes/authRoutes.js`**:
   - `POST /login` -> `authController.login`
   - `GET /me` -> `authenticate`, `authController.me`
   - *(Opcional si se aprueba)* `POST /register` -> protegido con `authenticate` + `authorizeRoles('ADMIN')` para alta de personal del hotel.
3. **Montaje en `index.js`**:
   - Registrar `app.use('/api/auth', authRoutes);`.
   - Agregar un manejador global de errores para respuestas JSON consistentes (`400`, `401`, `403`, `500`) sin filtrar stack traces en producción.

---

## 3. Plan de pruebas y verificación

Una vez implementado, validar el flujo completo ejecutando el servidor (`npm.cmd run dev` o `npm run dev`):

| Caso de prueba | Endpoint | Resultado esperado |
| :--- | :--- | :--- |
| Salud de BD y Prisma | `GET /health` | `200 OK` con `database: "connected"`, `prisma: "connected"` y `roomsCount` |
| Datos faltantes en login | `POST /api/auth/login` (sin `email` o `password`) | `400 Bad Request` |
| Credenciales inválidas | `POST /api/auth/login` (email inexistente o password erróneo) | `401 Unauthorized` |
| Usuario inactivo/suspendido | `POST /api/auth/login` (`status !== 'ACTIVE'`) | `403 Forbidden` |
| Login exitoso | `POST /api/auth/login` (usuario `ACTIVE` y clave válida) | `200 OK`, devuelve `token` JWT, datos del usuario sin `password_hash` y actualiza `last_login` en Neon |
| Perfil sin token | `GET /api/auth/me` (sin `Authorization`) | `401 Unauthorized` |
| Perfil autenticado | `GET /api/auth/me` (`Authorization: Bearer <token>`) | `200 OK` con perfil y rol del usuario |

---

## 4. Decisiones pendientes antes de implementar
1. **Datos iniciales en Neon:** Confirmar si ya existen filas en `roles` y `users`, o si se incluye un script seed para crear roles base y un usuario administrador de prueba.
2. **Registro de usuarios:** Definir si se implementa `POST /api/auth/register` (solo para administradores autenticados) en esta misma entrega o únicamente `login` + `me`.
3. **Transporte del JWT:** Confirmar si el frontend consumirá el token por header `Authorization: Bearer <token>` o también mediante cookie `HttpOnly`.
