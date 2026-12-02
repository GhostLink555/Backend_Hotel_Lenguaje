const { Pool } = require('pg');
require('dotenv').config();

if (!process.env.DATABASE_URL) {
  throw new Error('Falta la variable de entorno DATABASE_URL en el archivo .env');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 30000,
  statement_timeout: 10000,
  max: 10,
});

pool.on('error', (err) => {
  console.error('Error inesperado en el pool de PostgreSQL:', err);
});

async function testConnection(retries = 2, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      const client = await pool.connect();
      try {
        const result = await client.query('SELECT NOW() AS now');
        console.log('Conectado a Neon PostgreSQL:', result.rows[0].now);
        return result.rows[0];
      } finally {
        client.release();
      }
    } catch (err) {
      if (attempt <= retries) {
        console.warn(`Reintentando conexión a Neon (${attempt}/${retries})...`);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      } else {
        throw err;
      }
    }
  }
}

module.exports = {
  pool,
  query: (text, params) => pool.query(text, params),
  testConnection,
};

