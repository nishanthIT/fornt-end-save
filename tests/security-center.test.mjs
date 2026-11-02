import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

let server, SecurityCenter, filters, tokens, requestHelpers, logger, api, apiBase;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ default: SecurityCenter, emptySecurityFilters: filters } = await server.ssrLoadModule('/src/pages/SecurityCenter.tsx'));
  tokens = await server.ssrLoadModule('/src/utils/sessionToken.ts');
  requestHelpers = await server.ssrLoadModule('/src/utils/apiFetch.ts');
  logger = await server.ssrLoadModule('/src/utils/logger.ts');
  api = (await server.ssrLoadModule('/src/utils/axiosInstance.ts')).default;
  apiBase = (await server.ssrLoadModule('/src/config/api.ts')).API_CONFIG.BASE_URL;
});
after(async () => { tokens?.clearSessionToken(); await server?.close(); });

function render(events = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } });
  client.setQueryData(['security', 'overview'], { totalEvents: events.length, failedLogins: 2, rateLimitViolations: 3, suspectedScraping: 4, unauthorizedAccess: 5, restrictedAccounts: 6, ipRestrictions: 7, highSeverityEvents: 8 });
  client.setQueryData(['security', 'events', filters, 1], { events, total: events.length, page: 1, pageSize: 25 });
  client.setQueryData(['security', 'restrictions', 1], { restrictions: [], total: 0, pageSize: 25 });
  const result = renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(SecurityCenter)));
  client.clear();
  return result;
}

test('security view displays metrics, investigation evidence and escaped attacker-controlled content', () => {
  const html = render([{ id: 'event-test', createdAt: '2026-10-28T00:00:00.000Z', username: '<img src=x onerror=alert(1)>', subjectKey: 'CUSTOMER:42', category: 'scraping', severity: 'high', reason: '<script>fetch("/admin")</script>', method: 'GET', endpoint: '/products/:id', action: 'restricted', status: 'OPEN' }]);
  for (const label of ['Security Center', 'Failed logins', 'Suspected scraping', 'Restricted accounts', 'IP restrictions', 'CUSTOMER:42', '/products/:id']) assert.ok(html.includes(label), label);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img/);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img src=x'));
});

test('filter values match backend allowlists and controls start locked', () => {
  const html = render();
  assert.match(html, /No security events match these filters/);
  for (const value of ['low', 'medium', 'high', 'critical', 'authentication', 'authorization', 'scraping', 'REVIEWED', 'RESOLVED']) assert.ok(html.includes(`value="${value}"`), value);
  assert.match(html, /Current administrator password/);
  assert.match(html, /type="password"/);
  assert.match(html, /disabled=""[^>]*>Confirm identity/);
});

test('session tokens never persist and legacy browser credentials are removed', () => {
  const calls = [];
  const previousWindow = global.window;
  global.window = { localStorage: { removeItem: key => calls.push(['local', key]), setItem: () => assert.fail('must not persist token') }, sessionStorage: { removeItem: key => calls.push(['session', key]), setItem: () => assert.fail('must not persist token') } };
  try {
    tokens.setSessionToken('synthetic-session');
    assert.equal(tokens.getSessionToken(), 'synthetic-session');
    tokens.clearSessionToken();
    assert.equal(tokens.getSessionToken(), null);
    assert.deepEqual(calls, [['local', 'auth_token'], ['session', 'auth_token'], ['local', 'auth_token'], ['session', 'auth_token']]);
  } finally { global.window = previousWindow; }
});

test('fetch includes cookies only for configured API origin and path', async () => {
  const oldFetch = global.fetch, oldWindow = global.window;
  const calls = [];
  global.window = { location: { origin: 'https://admin.fixture.test' } };
  global.fetch = async (...args) => { calls.push(args); return { ok: true }; };
  try {
    const base = new URL(apiBase, global.window.location.origin);
    await requestHelpers.apiFetch(`${base.href.replace(/\/$/, '')}/products/fixture`, { method: 'GET' });
    await requestHelpers.apiFetch('https://untrusted.fixture.test/api/products/fixture');
    await requestHelpers.apiFetch(`${base.origin}/api-lookalike/fixture`);
    assert.equal(calls[0][1].credentials, 'include');
    assert.equal(calls[1][1]?.credentials, undefined);
    assert.equal(calls[2][1]?.credentials, undefined);
  } finally { global.fetch = oldFetch; global.window = oldWindow; }
});

test('Axios bearer injection is scoped to the configured API', async () => {
  tokens.setSessionToken('synthetic-session');
  const adapter = async config => ({ config, data: config.headers.Authorization, status: 200, statusText: 'OK', headers: {} });
  assert.equal((await api.get('/products/fixture', { adapter })).data, 'Bearer synthetic-session');
  assert.equal((await api.get('https://untrusted.fixture.test/api/products/fixture', { adapter })).data, undefined);
  tokens.clearSessionToken();
});

test('log redaction strips credentials and Axios request payloads', () => {
  const result = logger.redactLogValue({ password: 'private', Authorization: 'Bearer private', otp: '111111', config: { data: 'private' }, response: { data: 'private' }, message: 'Bearer private', safe: 'operation failed' });
  assert.equal(result.password, '[redacted]');
  assert.equal(result.Authorization, '[redacted]');
  assert.equal(result.otp, '[redacted]');
  assert.equal(result.config, '[redacted]');
  assert.equal(result.response, '[redacted]');
  assert.equal(result.message, 'Bearer [redacted]');
  assert.equal(result.safe, 'operation failed');
});


test('cookie-only reload omits synthetic null bearer; actual invalid bearer is preserved for rejection', async () => {
  const oldFetch = global.fetch;
  const calls = [];
  global.fetch = async (...args) => { calls.push(args); return { ok: true }; };
  try {
    tokens.clearSessionToken();
    await requestHelpers.apiFetch(`${apiBase}/news?all=true`, { headers: { Authorization: 'Bearer null' } });
    await requestHelpers.apiFetch(`${apiBase}/news?all=true`, { headers: { Authorization: 'Bearer invalid-explicit-token' } });
    assert.equal(calls[0][1].headers.has('Authorization'), false);
    assert.equal(calls[0][1].credentials, 'include');
    assert.equal(calls[1][1].headers.get('Authorization'), 'Bearer invalid-explicit-token');
  } finally { global.fetch = oldFetch; }
});

test('management pagination loads bounded pages and stops on a denied page', async () => {
  const oldFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    calls.push(url);
    return { ok: true, json: async () => ({ news: [{ id: calls.length }], hasMore: calls.length < 2 }) };
  };
  try {
    assert.deepEqual(await requestHelpers.fetchAdminPages(`${apiBase}/news?all=true`, 'news'), [{ id: 1 }, { id: 2 }]);
    assert.match(calls[0], /page=1$/);
    assert.match(calls[1], /page=2$/);
    calls.length = 0;
    global.fetch = async url => {
      calls.push(url);
      return { ok: false, json: async () => ({ error: 'Too many requests' }) };
    };
    await assert.rejects(() => requestHelpers.fetchAdminPages(`${apiBase}/news?all=true`, 'news'), /Too many requests/);
    assert.equal(calls.length, 1);
  } finally { global.fetch = oldFetch; }
});
