class AppError extends Error {
  /**
   * Error operacional controlado para respuestas HTTP predecibles.
   * @param {string} message - Mensaje en español orientado al usuario.
   * @param {number} [statusCode=500] - Código de estado HTTP.
   * @param {string|null} [code=null] - Código interno descriptivo (ej. ROOM_NOT_FREE).
   */
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;

