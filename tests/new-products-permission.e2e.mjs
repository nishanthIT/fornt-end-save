// Run Vite with VITE_API_BASE_URL=http://127.0.0.1:4178/api on port 4178.
// PAYMI_PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs node tests/new-products-permission.e2e.mjs
// API responses are local fixtures; no real account or database is used.
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PAYMI_PLAYWRIGHT_MODULE || 'playwright-core');
const site = process.env.PAYMI_BROWSER_ORIGIN || 'http://127.0.0.1:4178';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(site).hostname));
const permission = 'new_products.manage';
const browser = await chromium.launch({ executablePath: process.env.PAYMI_CHROMIUM || '/usr/bin/chromium', headless: true });
const errors = [];

async function fixture(permissions, userType = 'EMPLOYEE') {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const requests = [], approvals = [], staffChanges = [];
  const staff = { id: 20, name: 'Fixture Staff', email: 'staff@example.test', phoneNo: '1234567890', status: 'ACTIVE', permissions: ['catalog.read'], activities: [] };
  let pending = [{ id: 'pending-fixture', title: 'Customer submission', barcode: '5999999999999', retailSize: '500ML', caseSize: '1', packetSize: '1', category: 'USER_SUBMITTED_PENDING' }];
  await context.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== site) return route.abort();
    if (!url.pathname.startsWith('/api/')) return route.continue();
    requests.push({ method: request.method(), path: url.pathname });
    let body = { success: true, data: [] };
    if (url.pathname === '/api/auth/me') body = { user: { id: 1, email: 'fixture@example.test', name: 'Fixture User', userType, companyAccess: { role: userType === 'ADMIN' ? 'ADMIN' : 'STAFF', permissions } } };
    else if (url.pathname === '/api/products/pending-submissions') body = { success: true, data: pending };
    else if (url.pathname.endsWith('/approve')) {
      approvals.push(request.postDataJSON());
      pending = [];
      body = { success: true };
    } else if (url.pathname === '/api/productFilters') body = { success: true, categories: ['Grocery', 'Soft Drinks'], aisles: [] };
    else if (url.pathname === '/api/filterProducts') body = { products: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 0 } };
    else if (url.pathname === '/api/getallemploy') body = { success: true, data: [staff] };
    else if (url.pathname === '/api/updateEmployee/20') {
      staffChanges.push(request.postDataJSON());
      Object.assign(staff, request.postDataJSON());
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${site}/login`);
  await page.getByRole('navigation').waitFor();
  return { context, page, requests, approvals, staffChanges };
}

async function review(f) {
  await f.page.getByRole('link', { name: 'Products', exact: true }).click();
  await f.page.getByRole('button', { name: 'New Products (1)', exact: true }).click();
  const dialog = f.page.getByRole('dialog');
  await dialog.getByRole('button', { name: /Customer submission/ }).click();
  await dialog.locator('input').nth(0).fill('Reviewed product');
  await dialog.locator('input').nth(2).fill('750ML');
  await dialog.locator('select').selectOption('Grocery');
  await dialog.getByRole('button', { name: 'Save To Database' }).click();
  await dialog.getByText('No pending products.', { exact: true }).waitFor();
  assert.equal(f.approvals.length, 1);
  assert.equal(f.approvals[0].title, 'REVIEWED PRODUCT');
  assert.equal(f.approvals[0].retailSize, '750ML');
  assert.equal(f.approvals[0].category, 'Grocery');
}

try {
  const disabled = await fixture(['catalog.read', 'catalog.write']);
  await disabled.page.getByRole('link', { name: 'Products', exact: true }).click();
  await disabled.page.getByText('No products found', { exact: true }).waitFor();
  assert.equal(await disabled.page.getByRole('button', { name: /^New Products/ }).count(), 0);
  assert.equal(disabled.requests.some(r => r.path.includes('pending-submissions')), false);
  await disabled.context.close();
  console.log('PASS: catalog staff without permission neither see nor fetch New Products');

  const reviewer = await fixture([permission]);
  await review(reviewer);
  assert.equal(await reviewer.page.getByPlaceholder('Search products...').count(), 0);
  assert.equal(await reviewer.page.getByRole('button', { name: 'Add Product', exact: true }).count(), 0);
  assert.equal(reviewer.requests.some(r => r.path === '/api/filterProducts'), false);
  await reviewer.context.close();
  console.log('PASS: permission-only staff can edit and save through the existing review dialog');

  const denied = await fixture([]);
  assert.equal(await denied.page.getByRole('link', { name: 'Products', exact: true }).count(), 0);
  await denied.page.goto(`${site}/products`);
  await denied.page.waitForURL(/\/(?:employee-dashboard|login)$/);
  assert.equal(denied.requests.some(r => r.path.includes('pending-submissions')), false);
  await denied.context.close();
  console.log('PASS: staff without either permission cannot enter Products directly');

  const admin = await fixture(['catalog.read', 'catalog.write', 'staff.manage', permission], 'ADMIN');
  await review(admin);
  await admin.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
  await admin.page.getByRole('link', { name: 'Company Staff', exact: true }).click();
  await admin.page.getByText('Fixture Staff', { exact: true }).waitFor();
  for (const enabled of [true, false]) {
    await admin.page.locator('button').filter({ has: admin.page.locator('svg.lucide-square-pen') }).click();
    const dialog = admin.page.getByRole('dialog');
    const toggle = dialog.getByRole('checkbox', { name: 'Manage New Products', exact: true });
    assert.equal(await toggle.isChecked(), !enabled);
    await toggle.setChecked(enabled);
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(admin.staffChanges.at(-1).permissions.includes(permission), enabled);
    assert.ok(admin.staffChanges.at(-1).permissions.includes('catalog.read'));
  }
  await admin.context.close();
  console.log('PASS: admins retain approval and can enable/disable Manage New Products per staff member');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
