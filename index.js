require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { testConnection } = require('./src/config/db');
const prisma = require('./src/config/prisma');
const authRoutes = require('./src/routes/authRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

app.get('/health', async (_req, res) => {
  try {
    const dbStatus = await testConnection();
    const roomsCount = await prisma.rooms.count();
    res.json({
      ok: true,
      database: 'connected',
      prisma: 'connected',
      roomsCount,
      serverTime: dbStatus.now,
    });
  } catch (error) {
    console.error('Error en /health:', error);
    res.status(500).json({ ok: false, error: 'Database connection failed' });
  }
});

app.use('/api/auth', authRoutes);

app.use((_req, res) => {
  res.status(404).json({ ok: false, error: 'Route not found.' });
});

app.use((err, _req, res, _next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ ok: false, error: 'Invalid JSON payload.' });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error('Unhandled server error:', err);
  }

  return res.status(statusCode).json({
    ok: false,
    error: statusCode >= 500 ? 'Internal server error.' : err.message,
  });
});

async function startServer() {
  try {
    await testConnection();
    app.listen(PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('No se pudo conectar a la base de datos al iniciar:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
};

