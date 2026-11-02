// Raw Axios errors contain request credentials; production console output must
// not include request objects, response bodies, identities, or supplier prices.
const dev = import.meta.env.DEV;
const secretKey = /password|token|authorization|cookie|secret|otp|api.?key/i;
export function redactLogValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > 4) return '[truncated]';
  if (typeof value === 'string') return value
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]');
  // Axios errors retain request bodies and headers in config/request/response.
  if (value instanceof Error) return { name: value.name, message: redactLogValue(value.message) };
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.slice(0, 20).map(item => redactLogValue(item, depth + 1, seen));
  return Object.fromEntries(Object.entries(value).slice(0, 30).map(([key, entry]) => [key,
    secretKey.test(key) || ['config', 'request', 'response'].includes(key) ? '[redacted]' : redactLogValue(entry, depth + 1, seen),
  ]));
}
const safe = (args: unknown[]) => args.map(value => redactLogValue(value));
export const logger = {
  log: (...args: unknown[]) => { if (dev) console.log(...safe(args)); },
  info: (...args: unknown[]) => { if (dev) console.info(...safe(args)); },
  debug: (...args: unknown[]) => { if (dev) console.debug(...safe(args)); },
  warn: (...args: unknown[]) => { if (dev) console.warn(...safe(args)); },
  error: (...args: unknown[]) => { if (dev) console.error(...safe(args)); },
};
