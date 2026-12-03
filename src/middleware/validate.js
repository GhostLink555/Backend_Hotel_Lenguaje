const AppError = require('../utils/AppError');

/**
 * Express middleware that validates a request using the provided schema function.
 * @param {(req: import('express').Request) => { errors: string[], data?: object }} schemaFn
 */
function validate(schemaFn) {
  return (req, _res, next) => {
    const result = schemaFn(req);
    if (result.errors && result.errors.length > 0) {
      return next(new AppError(result.errors[0], 400));
    }
    req.validated = result.data || {};
    return next();
  };
}

module.exports = validate;
