const Redis = require('ioredis');
const env = require('./env');

let client = null;
let lastErrorLogged = false;

if (env.REDIS_URL && env.NODE_ENV !== 'test') {
  client = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy(times) {
      if (times > 3) return null; // Deja de reintentar en bucle; modo fail-open
      return Math.min(times * 500, 2000);
    },
  });

  client.on('ready', () => {
    lastErrorLogged = false;
    console.log('Conectado a Redis correctamente');
  });

  client.on('error', (err) => {
    if (!lastErrorLogged) {
      lastErrorLogged = true;
      console.warn(
        `[Redis fail-open] Caché deshabilitado temporalmente (${err.code || err.message})`
      );
    }
  });
}

const isRedisReady = () => Boolean(client && client.status === 'ready');

async function connectRedis() {
  if (!client) return false;
  try {
    await client.connect();
    return true;
  } catch {
    return false;
  }
}

async function closeRedis() {
  if (!client) return;
  try {
    if (client.status === 'ready' || client.status === 'connecting') {
      await client.quit();
    } else {
      client.disconnect();
    }
  } catch {
    client.disconnect();
  }
}

module.exports = {
  redis: client,
  isRedisReady,
  connectRedis,
  closeRedis,
};

