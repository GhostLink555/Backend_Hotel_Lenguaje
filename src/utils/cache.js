const { redis, isRedisReady } = require('../config/redis');
const env = require('../config/env');

const CACHE_TTL = {
  LONG: 120,  // 2 minutos (Grupo A: roles, revenue, revenue/by-department)
  SHORT: 60,  // 1 minuto  (Grupo B: food/menu, housekeeping/rooms)
};

const CACHE_PREFIX = {
  ROLES: 'hotel:roles:all',
  MENU: 'hotel:food:menu:',
  HOUSEKEEPING_ROOMS: 'hotel:housekeeping:rooms:',
  REVENUE: 'hotel:reports:revenue:',
  REVENUE_DEPT: 'hotel:reports:department:',
};

const getCache = async (key, client = redis) => {
  if (!client || (client === redis && !isRedisReady())) return null;
  try {
    const raw = await client.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const setCache = async (key, value, ttlSeconds, client = redis) => {
  if (!client || (client === redis && !isRedisReady())) return false;
  try {
    await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
    return true;
  } catch {
    return false;
  }
};

const delCache = async (key, client = redis) => {
  if (!client || (client === redis && !isRedisReady())) return false;
  try {
    await client.del(key);
    return true;
  } catch {
    return false;
  }
};

const invalidateByPrefix = async (prefix, client = redis) => {
  if (!client || (client === redis && !isRedisReady())) return 0;
  try {
    let cursor = '0';
    let deleted = 0;
    do {
      const [nextCursor, keys] = await client.scan(
        cursor,
        'MATCH',
        `${prefix}*`,
        'COUNT',
        100
      );
      cursor = nextCursor;
      if (keys.length > 0) {
        deleted += await client.del(...keys);
      }
    } while (cursor !== '0');
    return deleted;
  } catch {
    return 0;
  }
};

/**
 * Patrón Cache-Aside fail-open: lee de Redis; si es MISS o Redis no responde,
 * ejecuta `fetcher()` contra Neon y almacena el resultado con TTL.
 * @returns {Promise<{ data: any, cacheStatus: 'HIT' | 'MISS', ttlRemaining: number }>}
 */
const withCache = async (key, ttlSeconds, fetcher, client = redis) => {
  const cached = await getCache(key, client);
  if (cached !== null) {
    let ttlRemaining = ttlSeconds;
    try {
      if (typeof client?.ttl === 'function') {
        const t = await client.ttl(key);
        if (t >= 0) ttlRemaining = t;
      }
    } catch {
      // ignore
    }
    if (env.NODE_ENV === 'development') {
      console.log(`[REDIS HIT] ${key} (expira en ${ttlRemaining}s)`);
    }
    return { data: cached, cacheStatus: 'HIT', ttlRemaining };
  }

  const fresh = await fetcher();
  const saved = await setCache(key, fresh, ttlSeconds, client);
  if (env.NODE_ENV === 'development') {
    console.log(
      saved
        ? `[REDIS MISS -> GUARDADO] ${key} (TTL: ${ttlSeconds}s)`
        : `[REDIS MISS -> SIN REDIS] ${key}`
    );
  }
  return { data: fresh, cacheStatus: 'MISS', ttlRemaining: saved ? ttlSeconds : 0 };
};

module.exports = {
  CACHE_TTL,
  CACHE_PREFIX,
  getCache,
  setCache,
  delCache,
  invalidateByPrefix,
  withCache,
};

