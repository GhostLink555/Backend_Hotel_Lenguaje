exports.success = (res, data, statusCode = 200, meta = {}) =>
  res.status(statusCode).json({ success: true, data, ...meta });

exports.created = (res, data) =>
  res.status(201).json({ success: true, data });

exports.noContent = (res) => res.status(204).send();

