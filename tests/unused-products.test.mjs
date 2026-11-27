import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server, model, Table, api;
before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  model = await server.ssrLoadModule('/src/features/products/unused.ts');
  ({ default: Table } = await server.ssrLoadModule('/src/features/products/UnusedProductTable.tsx'));
  api = (await server.ssrLoadModule('/src/utils/axiosInstance.ts')).default;
});
after(async () => { await server?.close(); });

const eligible = { id: 'eligible', title: 'Old product', barcode: '00123456789', caseBarcode: '5000000000001', lastUsedAt: null, createdAt: '2026-01-01T00:00:00Z', protected: false, protectionReasons: [] };
const protectedProduct = { ...eligible, id: 'protected', title: '<script>unsafe</script>', protected: true, protectionReasons: ['Referenced by shopping lists'] };

test('selection uses only current page and removes records that became protected', () => {
  const ids = new Set(['eligible', 'protected', 'another-page']);
  assert.deepEqual(model.selectedDeletableProducts([eligible, protectedProduct], ids).map(row => row.id), ['eligible']);
  assert.deepEqual(model.selectedDeletableProducts([{ ...eligible, protected: true }], ids), []);
  assert.deepEqual(model.selectedDeletableProducts([{ ...eligible, protected: undefined }], ids), []);
});

test('eligibility table preserves barcode zeros, escapes names, and locks protected rows', () => {
  const html = renderToStaticMarkup(React.createElement(Table, { products: [eligible, protectedProduct], selected: new Set(['eligible', 'protected']), onSelection() {} }));
  assert.match(html, /00123456789/);
  assert.match(html, /Case:.*5000000000001/);
  assert.match(html, /No recorded use/);
  assert.match(html, /Tracked since/);
  assert.match(html, /Referenced by shopping lists/);
  assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  const protectedCheckbox = html.match(/<button\b[^>]*>/g).find(button => button.includes('aria-label="Select &lt;script&gt;unsafe&lt;/script&gt;"'));
  assert.match(protectedCheckbox, /\sdisabled=""/);
});

test('paged query and deletion send only bounded selected IDs and preserve skipped results', async () => {
  const original = api.defaults.adapter, calls = [];
  const result = { deletedIds: ['eligible'], skipped: [{ id: 'changed', reason: 'Recently used' }] };
  api.defaults.adapter = async config => {
    calls.push(config);
    return { status: 200, statusText: 'OK', headers: {}, config, data: config.method === 'post' ? result : { products: [eligible], pagination: { page: 2, limit: 50, total: 51, totalPages: 2 } } };
  };
  try {
    const page = await model.fetchUnusedProducts(180, '  00123  ', 2);
    assert.equal(page.pagination.page, 2);
    assert.equal(calls[0].url, '/admin/products/unused');
    assert.deepEqual(calls[0].params, { days: 180, search: '00123', page: 2, limit: 50 });
    assert.deepEqual(await model.deleteUnusedProducts(['eligible', 'changed', 'eligible'], 180), result);
    assert.equal(calls[1].url, '/admin/products/unused/bulk-delete');
    assert.deepEqual(JSON.parse(calls[1].data), { productIds: ['eligible', 'changed'], days: 180 });
    for (const days of [0, -1, 1.5, 3651, NaN]) await assert.rejects(() => model.deleteUnusedProducts(['eligible'], days));
    await assert.rejects(() => model.deleteUnusedProducts([], 30));
    await assert.rejects(() => model.deleteUnusedProducts(Array.from({ length: 51 }, (_, i) => String(i)), 30));
    assert.equal(calls.length, 2, 'invalid destructive requests never reach the API');
  } finally { api.defaults.adapter = original; }
});

test('failed deletion is surfaced without automatically retrying a destructive request', async () => {
  const original = api.defaults.adapter;
  let attempts = 0;
  api.defaults.adapter = async () => { attempts++; throw { response: { status: 403, data: { error: 'Admin access required' } } }; };
  try {
    await assert.rejects(() => model.deleteUnusedProducts(['eligible'], 30), error => model.cleanupError(error) === 'Admin access required');
    assert.equal(attempts, 1);
  } finally { api.defaults.adapter = original; }
});
