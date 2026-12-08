/**
 * Recursively strips MongoDB operator keys ($...) and dotted keys from objects
 * to protect against NoSQL injection without reassigning read-only Express getters.
 */
function sanitizeObject(target) {
  if (!target || typeof target !== 'object') return target;

  if (Array.isArray(target)) {
    for (let i = 0; i < target.length; i += 1) {
      sanitizeObject(target[i]);
    }
    return target;
  }

  for (const key of Object.keys(target)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete target[key];
    } else if (target[key] && typeof target[key] === 'object') {
      sanitizeObject(target[key]);
    }
  }
  return target;
}

function mongoSanitize(req, _res, next) {
  if (req.body && typeof req.body === 'object') sanitizeObject(req.body);
  if (req.params && typeof req.params === 'object') sanitizeObject(req.params);
  if (req.query && typeof req.query === 'object') sanitizeObject(req.query);
  next();
}

module.exports = mongoSanitize;
