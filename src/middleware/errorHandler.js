/**
 * Extrae el código de error de PostgreSQL incluso cuando Prisma Adapter lo envuelve.
 */
const extractPgCode = (err) =>
  err?.code ||
  err?.cause?.code ||
  err?.meta?.driverAdapterError?.cause?.originalCode ||
  err?.meta?.driverAdapterError?.cause?.code ||
  null;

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

  if (
    err.type === 'entity.parse.failed' ||
    (err instanceof SyntaxError && err.status === 400 && 'body' in err)
  ) {
    return res.status(400).json({
      success: false,
      message: 'JSON malformado en el cuerpo de la petición',
      code: 'INVALID_JSON',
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

  const pgCode = extractPgCode(err);

  if (pgCode === '23P01') {
    return res.status(409).json({
      success: false,
      message: 'La habitación ya tiene una reserva activa en ese rango de fechas',
      code: 'ROOM_OVERLAP',
    });
  }

  if (err.code === 'P2002' || pgCode === '23505') {
    return res.status(409).json({
      success: false,
      message: 'Registro duplicado',
      code: 'DUPLICATE_RECORD',
    });
  }

  if (err.code === 'P2003' || pgCode === '23503') {
    return res.status(409).json({
      success: false,
      message: 'Referencia inválida o registro en uso por otra entidad',
      code: 'FOREIGN_KEY_VIOLATION',
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      success: false,
      message: 'Registro no encontrado',
      code: 'RECORD_NOT_FOUND',
    });
  }

  if (err.code === 'P2023' || pgCode === '22P02') {
    return res.status(400).json({
      success: false,
      message: 'Formato de dato o identificador inválido',
      code: 'INVALID_INPUT',
    });
  }

  console.error('[ERROR NO OPERACIONAL]', err);
  return res.status(500).json({
    success: false,
    message: 'Error interno del servidor',
  });
};
