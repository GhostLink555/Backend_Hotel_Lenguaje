require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { testConnection } = require('./src/config/db');
const prisma = require('./src/config/prisma');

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

startServer();

