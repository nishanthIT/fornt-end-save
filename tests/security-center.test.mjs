import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

let server, SecurityCenter, filters, tokens, requestHelpers, logger, api, apiBase, components, model, settings;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  ({ default: SecurityCenter, emptySecurityFilters: filters } = await server.ssrLoadModule('/src/pages/SecurityCenter.tsx'));
  components = await server.ssrLoadModule('/src/features/security/components.tsx');
  model = await server.ssrLoadModule('/src/features/security/model.ts');
  settings = await server.ssrLoadModule('/src/features/security/SecuritySettings.tsx');
  tokens = await server.ssrLoadModule('/src/utils/sessionToken.ts');
  requestHelpers = await server.ssrLoadModule('/src/utils/apiFetch.ts');
  logger = await server.ssrLoadModule('/src/utils/logger.ts');
  api = (await server.ssrLoadModule('/src/utils/axiosInstance.ts')).default;
  apiBase = (await server.ssrLoadModule('/src/config/api.ts')).API_CONFIG.BASE_URL;
});
after(async () => { tokens?.clearSessionToken(); await server?.close(); });

function render(incidents = [], overview = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity, gcTime: 0 } } });
  client.setQueryData(['security', 'overview'], { suspiciousIncidents: incidents.length, activeInvestigations: 2, blockedAccounts: 3, warningsIssued: 4, recentIncidents: incidents, ...overview });
  client.setQueryData(['security', 'policy'], { values: { enforcementMode: 0 }, bounds: {} });
  const result = renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(SecurityCenter)));
  client.clear();
  return result;
}
const incident = { id: 'incident-test', firstSeenAt: '2026-11-17T00:00:00Z', lastSeenAt: '2026-11-17T00:01:00Z', username: '<img src=x onerror=alert(1)>', subjectKey: 'CUSTOMER:42', accountRole: 'External Customer', category: 'scraping', rule: 'LOOKUP_ENUMERATION', severity: 'high', riskScore: 72, requestCount: 43, uniqueRecords: 40, responseBytes: 12000, endpoints: ['/products/:id'], signals: [], evidence: {}, verified: false, reason: '<script>fetch("/admin")</script>', status: 'OPEN' };

test('overview renders real grouped incidents and escapes account and evidence text', () => {
  const html = render([incident]);
  for (const label of ['Security Center', 'Suspicious incidents', 'Active investigations', 'Blocked accounts', 'Warnings issued', 'CUSTOMER:42', 'External customer', 'Investigate', '72']) assert.ok(html.includes(label), label);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img/);
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img src=x'));
  assert.ok(!html.includes('IP restrictions'));
});

test('empty state, unavailable metrics and monitor mode are explicit; mutation controls start locked', () => {
  const html = render();
  assert.match(html, /No incidents to review/);
  assert.match(html, /Unlock controls/);
  assert.match(html, /Monitor only/);
  assert.match(html, /—/);
  assert.ok(!html.includes('Controls unlocked'));
  for (const label of ['Threat Detection', 'Anti-Scraping', 'Blocked Accounts', 'Investigations', 'Account Security', 'Settings']) assert.ok(html.includes(label), label);
});

test('anti-scraping rows show measured transfer, endpoints, warning stage and bounded risk without raw addresses', () => {
  const html = renderToStaticMarkup(React.createElement(components.IncidentRows, { incidents: [{ ...incident, riskScore: 3000, warningCount: 2, blocked: true, sourceIp: '8.8.8.8' }], onSelect: () => {}, extraction: true }));
  for (const text of ['100 / 100', '2 warnings', 'Access blocked', '40 unique records', '11.7 KB', '/products/:id']) assert.ok(html.replace(/<[^>]*>/g, '').replace(/<!--.*?-->/g, '').includes(text), text);
  assert.ok(!html.includes('3000'));
  assert.ok(!html.includes('8.8.8.8'));
  const configuredRisk = renderToStaticMarkup(React.createElement(components.Risk, { score: 72, severity: 'critical' }));
  assert.match(configuredRisk, /72 of 100, Critical severity/, 'display the backend classification under its configured thresholds');
});

test('policy draft rejects unsafe values and crossed risk thresholds and keeps emergency monitor switch available', () => {
  const policy = { values: { enforcementMode: 2, retentionDays: 10, riskObserveThreshold: 25, riskInvestigateThreshold: 50, riskHighThreshold: 70, riskCriticalThreshold: 85 }, bounds: { enforcementMode: [0, 2], retentionDays: [10, 10], riskObserveThreshold: [10, 49], riskInvestigateThreshold: [25, 69], riskHighThreshold: [50, 84], riskCriticalThreshold: [70, 100] } };
  assert.equal(settings.validPolicyDraft({ enforcementMode: 0 }, policy), true);
  for (const draft of [{}, { enforcementMode: 5 }, { riskObserveThreshold: 49, riskInvestigateThreshold: 30 }, { retentionDays: 11 }, { enforcementMode: Number.NaN }, { unknown: 2 }]) assert.equal(settings.validPolicyDraft(draft, policy), false);
  const html = renderToStaticMarkup(React.createElement(settings.default, { policy, canAct: true, reason: 'Reviewed workflow samples', confirm: () => {} }));
  assert.match(html, /Switch to monitor only now/);
  assert.match(html, /10 days/);
  assert.ok(!html.includes('Distinct products'));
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
