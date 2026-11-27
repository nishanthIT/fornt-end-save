// Fixtures only: no real account, API, catalog, or deletion is used.
// PAYMI_PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/unused-products.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const { chromium } = await import(process.env.PAYMI_PLAYWRIGHT_MODULE || 'playwright-core');
const site = 'http://127.0.0.1:4187';
process.env.VITE_API_BASE_URL = `${site}/api`;
const vite = await createServer({ server: { host: '127.0.0.1', port: 4187, strictPort: true, hmr: false } });
let browser;
const eligible = { id: 'eligible', title: 'Old product', barcode: '00123456789', caseBarcode: null, lastUsedAt: null, createdAt: '2026-01-01T00:00:00Z', protected: false, protectionReasons: [] };
const protectedProduct = { ...eligible, id: 'protected', title: 'List product', protected: true, protectionReasons: ['Referenced by shopping lists'] };
const changed = { ...eligible, id: 'changed', title: 'Recently used product' };
const errors = [];

async function fixture(userType) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const gets = [], deletes = [];
  let failDeletion = true, deleted = false;
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== site) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    let body = { success: true, data: [] }, status = 200;
    if (url.pathname === '/api/auth/me') body = { user: { id: 1, email: 'fixture@example.test', userType, companyAccess: { role: userType, permissions: ['catalog.read', 'catalog.write'] } } };
    else if (url.pathname === '/api/admin/products/unused' && request.method() === 'GET') {
      gets.push(Object.fromEntries(url.searchParams));
      body = { products: deleted ? [protectedProduct, { ...changed, protected: true, protectionReasons: ['Recently used'] }] : [eligible, protectedProduct, changed], pagination: { page: Number(url.searchParams.get('page')), limit: 50, total: 3, totalPages: 1 } };
    } else if (url.pathname === '/api/admin/products/unused/bulk-delete') {
      deletes.push(request.postDataJSON());
      if (failDeletion) { failDeletion = false; status = 503; body = { error: 'Temporary synchronization failure' }; }
      else { deleted = true; body = { deletedIds: ['eligible'], skipped: [{ id: 'changed', reason: 'Recently used' }] }; }
    }
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${site}/login`);
  await page.getByRole('navigation').waitFor();
  return { context, page, gets, deletes };
}

try {
  await vite.listen();
  browser = await chromium.launch({ executablePath: process.env.PAYMI_CHROMIUM || '/usr/bin/chromium', headless: true });
  const admin = await fixture('ADMIN');
  await admin.page.getByRole('link', { name: 'Unused Products', exact: true }).click();
  await admin.page.getByRole('checkbox', { name: 'Select Old product', exact: true }).waitFor();
  assert.equal(await admin.page.getByRole('checkbox', { name: 'Select List product', exact: true }).isDisabled(), true);
  await admin.page.getByRole('checkbox', { name: 'Select all eligible products on this page' }).click();
  assert.equal(await admin.page.getByRole('checkbox', { name: 'Select List product', exact: true }).isChecked(), false);
  await admin.page.getByLabel('Unused period', { exact: true }).selectOption('180');
  await admin.page.getByRole('button', { name: 'Apply filters' }).click();
  await admin.page.getByRole('button', { name: 'Review deletion (0)' }).waitFor();
  assert.equal(admin.gets.at(-1).days, '180');
  await admin.page.getByRole('checkbox', { name: 'Select all eligible products on this page' }).click();
  await admin.page.getByRole('button', { name: 'Review deletion (2)' }).click();
  const dialog = admin.page.getByRole('dialog');
  await dialog.getByText('Old product', { exact: true }).waitFor();
  assert.equal(admin.deletes.length, 0, 'review does not delete');
  await dialog.getByRole('button', { name: 'Delete selected products' }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Temporary synchronization failure' }).waitFor();
  assert.equal(admin.deletes.length, 1, 'failure is not retried automatically');
  await dialog.getByRole('button', { name: 'Delete selected products' }).click();
  await dialog.waitFor({ state: 'hidden' });
  await admin.page.getByRole('status').filter({ hasText: '1 product deleted. 1 skipped.' }).waitFor();
  assert.deepEqual(admin.deletes, [{ productIds: ['eligible', 'changed'], days: 180 }, { productIds: ['eligible', 'changed'], days: 180 }]);
  await admin.page.getByText('Recently used product: Recently used', { exact: true }).waitFor();
  assert.equal(await admin.page.getByRole('checkbox', { name: 'Select Old product', exact: true }).count(), 0);
  await admin.page.getByLabel('Days unused', { exact: true }).fill('0');
  assert.equal(await admin.page.getByRole('button', { name: 'Apply filters' }).isDisabled(), true);
  await admin.context.close();
  console.log('PASS: protected selection, filter reset, exact review, retry and partial deletion result');

  const staff = await fixture('EMPLOYEE');
  assert.equal(await staff.page.getByRole('link', { name: 'Unused Products', exact: true }).count(), 0);
  await staff.page.goto(`${site}/products/unused`);
  await staff.page.waitForURL(/\/(login|employee-dashboard)$/);
  assert.equal(staff.gets.length, 0, 'staff cannot fetch cleanup data through a direct route');
  await staff.context.close();
  console.log('PASS: company staff cannot enter unused-product cleanup');
  assert.deepEqual(errors, []);
} finally { await browser?.close(); await vite.close(); }
