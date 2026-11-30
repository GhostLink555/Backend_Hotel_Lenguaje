/**
 * Manejador global de errores para Express.
 * Debe registrarse siempre después de todas las rutas.
 */
module.exports = (err, _req, res, _next) => {
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
      code: err.code ?? null,
    });
  }

  if (err.name === 'ZodError') {
    const issues = err.issues ?? err.errors ?? [];
    return res.status(422).json({
      success: false,
      message: 'Error de validación',
      errors: issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err.code === 'P2002' || err.code === '23505') {
    return res.status(409).json({
      success: false,
      message: 'Registro duplicado',
      code: 'DUPLICATE_RECORD',
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Registro no encontrado',
      code: 'RECORD_NOT_FOUND',
    });
  }

  console.error('[ERROR NO OPERACIONAL]', err);
  return res.status(500).json({
    success: false,
    message: 'Error interno del servidor',
  });
};

