const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const env = require('./config/env');
const AppError = require('./utils/AppError');
const { globalLimiter } = require('./middlewares/rateLimiter');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

// Proxy reverso (rate limiting e IP real en producción)
app.set('trust proxy', 1);

// Seguridad y CORS estricto
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.allowedCorsOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(
        new AppError('Origen CORS no permitido', 403, 'CORS_FORBIDDEN')
      );
    },
  })
);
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

// Liveness liviano (sin consultas a BD ni conteos internos)
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    ts: new Date().toISOString(),
  });
});

// Rutas por módulo
app.use('/api/v1/auth',         require('./modules/administration/auth.routes'));
app.use('/api/v1/admin',        require('./modules/administration/administration.routes'));
app.use('/api/v1/frontdesk',    require('./modules/frontdesk/frontdesk.routes'));
app.use('/api/v1/housekeeping', require('./modules/housekeeping/housekeeping.routes'));
app.use('/api/v1/maintenance',  require('./modules/maintenance/maintenance.routes'));
app.use('/api/v1/food',         require('./modules/foodbeverage/foodbeverage.routes'));
app.use('/api/v1/guests',       require('./modules/guests/guests.routes'));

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
