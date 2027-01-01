// Small helpers shared by the routes: error type, async wrapper, input checks.

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Express 4 ignores rejected promises, which would take the whole process down. */
export const wrap = (fn) => (req, res, next) =>
  Promise.resolve().then(() => fn(req, res, next)).catch(next);

/** Returns a checked string, or undefined when an optional value is missing. */
export function text(value, field, { min = 1, max = 200, trim = true, optional = false } = {}) {
  if (value === undefined || value === null) {
    if (optional) return undefined;
    throw new HttpError(400, `${field} required`);
  }
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text`);
  const result = trim ? value.trim() : value;
  if (result.length < min)
    throw new HttpError(400, min === 1 ? `${field} required` : `${field} must be at least ${min} characters`);
  if (result.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return result;
}

/** Reads a whole number from a query string value. */
export function integer(value, field, { min, max, fallback }) {
  if (value === undefined || value === '') return fallback;
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isInteger(n) || n < min || n > max)
    throw new HttpError(400, `${field} must be a whole number between ${min} and ${max}`);
  return n;
}

export function oneOf(value, field, allowed, fallback) {
  if (value === undefined || value === '') return fallback;
  if (!allowed.includes(value)) throw new HttpError(400, `Invalid ${field}. Use: ${allowed.join(', ')}`);
  return value;
}
