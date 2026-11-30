const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { testConnection } = require('./config/db');
const prisma = require('./config/prisma');
const { globalLimiter } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Seguridad y parseo
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '10kb' }));
app.use('/api/', globalLimiter);

// Rutas base
app.get('/', (_req, res) => {
  res.json({
    success: true,
    message: 'API del Hotel funcionando',
    health: '/health',
  });
});

app.get('/health', async (_req, res, next) => {
  try {
    const dbStatus = await testConnection();
    const roomsCount = await prisma.rooms.count();
    res.json({
      success: true,
      database: 'connected',
      prisma: 'connected',
      roomsCount,
      serverTime: dbStatus.now,
    });
  } catch (error) {
    next(error);
  }
});

// Rutas por módulo (se habilitan conforme avanza cada fase)
// Fase 1:
// app.use('/api/v1/auth',         require('./modules/administration/auth.routes'));
// app.use('/api/v1/admin',        require('./modules/administration/administration.routes'));
// Fase 2:
// app.use('/api/v1/frontdesk',    require('./modules/frontdesk/frontdesk.routes'));
// Fase 3:
// app.use('/api/v1/housekeeping', require('./modules/housekeeping/housekeeping.routes'));
// Fase 4:
// app.use('/api/v1/maintenance',  require('./modules/maintenance/maintenance.routes'));
// Fase 5:
// app.use('/api/v1/food',         require('./modules/foodbeverage/foodbeverage.routes'));
// Fase 6:
// app.use('/api/v1/guests',       require('./modules/guests/guests.routes'));

// 404
app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Ruta no encontrada',
  });
});

// Error handler siempre al final
app.use(errorHandler);

module.exports = app;

