/**
 * Application error carrying an HTTP status code for API responses.
 */
class AppError extends Error {
  /**
   * @param {string} message - User-facing error message.
   * @param {number} [statusCode=500] - HTTP status code.
   */
  constructor(message, statusCode = 500) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
  }
}

module.exports = AppError;
