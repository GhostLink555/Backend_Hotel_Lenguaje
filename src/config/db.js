const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not configured in environment variables.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

/**
 * Executes a lightweight query to verify PostgreSQL connectivity.
 * @returns {Promise<{ now: Date }>} Current database timestamp row.
 */
async function testConnection() {
  const { rows } = await pool.query('SELECT NOW() AS now');
  return rows[0];
}

module.exports = {
  pool,
  testConnection,
};
