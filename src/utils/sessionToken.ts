// Bearer credentials never persist in browser storage. Same-site reloads use
// the backend's HttpOnly session cookie; cross-site installs may need sign-in.
let token: string | null = null;

export function removeLegacySessionToken() {
  if (typeof window === 'undefined') return;
  try { window.localStorage.removeItem('auth_token'); } catch { /* Storage may be disabled. */ }
  try { window.sessionStorage.removeItem('auth_token'); } catch { /* Storage may be disabled. */ }
}

removeLegacySessionToken();
export const getSessionToken = () => token;
export const setSessionToken = (value: string) => { removeLegacySessionToken(); token = value; };
export const clearSessionToken = () => { token = null; removeLegacySessionToken(); };
