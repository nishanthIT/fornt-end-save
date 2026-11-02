import { API_CONFIG } from '@/config/api';
import { getSessionToken } from './sessionToken';

// Existing calls keep their headers/body; include the HttpOnly session cookie
// when a same-site page reload has intentionally lost its in-memory bearer.
export function apiFetch(input: RequestInfo | URL, init?: RequestInit) {
  if (!isConfiguredApiUrl(input)) return fetch(input, init);
  const headers = new Headers(input instanceof Request ? input.headers : undefined);
  new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
  // Older screens interpolate an absent token. Such a synthetic credential must
  // not prevent a same-site reload from using its HttpOnly session cookie.
  if (/^Bearer\s+(?:null|undefined)$/i.test(headers.get('Authorization') || '')) headers.delete('Authorization');
  const token = getSessionToken();
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers, credentials: 'include' });
}

/** Bounded API pages are fetched sequentially; any denied page aborts the load. */
export async function fetchAdminPages<T>(url: string, field: string): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; page <= 1000; page++) {
    const response = await apiFetch(`${url}${url.includes('?') ? '&' : '?'}page=${page}`);
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || 'Unable to load management records');
    if (!Array.isArray(payload[field])) throw new Error('Invalid management response');
    rows.push(...payload[field]);
    if (!payload.hasMore) return rows;
  }
  throw new Error('The result is too large. Please narrow the selection.');
}

export function isConfiguredApiUrl(input: RequestInfo | URL) {
  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const base = new URL(API_CONFIG.BASE_URL, origin);
  const target = new URL(input instanceof Request ? input.url : String(input), origin);
  const apiPath = base.pathname.replace(/\/$/, '');
  return target.origin === base.origin &&
    (target.pathname === apiPath || target.pathname.startsWith(`${apiPath}/`));
}
