const env = require('./src/config/env');
const app = require('./src/app');
const { pool, testConnection } = require('./src/config/db');
const { connectRedis, closeRedis } = require('./src/config/redis');
const prisma = require('./src/config/prisma');

let server;
let shuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nRecibida señal ${signal}. Cerrando servidor limpiamente...`);

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closeRedis();
    await prisma.$disconnect();
    await pool.end();
    console.log('Recursos liberados correctamente.');
    process.exit(exitCode);
  } catch (err) {
    console.error('Error durante el apagado limpio:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err);
  shutdown('uncaughtException', 1);
});

async function startServer() {
  try {
    await testConnection();
    await connectRedis();
    server = app.listen(env.PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${env.PORT}`);
    });
  } catch (error) {
    console.error('No se pudo conectar a la base de datos al iniciar:', error);
    await closeRedis().catch(() => {});
    await prisma.$disconnect().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(1);
  }
}

startServer();
