import { test, expect } from '@playwright/test';
const api = 'http://127.0.0.1:5299';
let productId;
test.beforeEach(async ({ request, context }) => {
  await context.route('**/*', route => /^http:\/\/127\.0\.0\.1:(5298|5299)\//u.test(route.request().url()) ? route.continue() : route.abort());
  productId = (await (await request.post(api + '/__test/reset')).json()).productId;
});
async function create(request, index = 0) {
  const response = await request.post(api + '/api/orders', {
    headers: { Authorization: 'Bearer customer', 'Idempotency-Key': 'account-regression-' + String(index).padStart(20, '0') },
    data: { items: [{ productId, quantity: index === 0 ? 2 : 1, options: { size: 'M', fit: 'Regular Fit' } }], contact: { name: 'Disposable account test', phone: '+919876543210' } },
  });
  expect(response.status()).toBe(201);
  return (await response.json()).request;
}
async function login(page) {
  await page.addInitScript(() => { if (!sessionStorage.getItem('fixture-role')) sessionStorage.setItem('fixture-role', 'customer'); });
  await page.goto('/profile');
}
test('account counts, filters, search, sorting, pagination, details and ownership use saved records', async ({ page, request }) => {
  const orders = [];
  for (let i = 0; i < 10; i++) orders.push(await create(request, i));
  const change = await request.put(api + '/api/orders/' + orders[0]._id + '/status', { headers: { Authorization: 'Bearer admin' }, data: { status: 'contacted', expectedStatus: 'submitted' } });
  expect(change.status()).toBe(200);
  expect((await request.put(api + '/api/orders/' + orders[0]._id + '/status', { headers: { Authorization: 'Bearer admin' }, data: { status: 'confirmed', expectedStatus: 'contacted' } })).status()).toBe(200);
  await login(page);
  const main = page.locator('main');
  await expect(main.getByRole('button', { name: 'Total requests 10' })).toBeVisible();
  await expect(main.getByRole('button', { name: 'Awaiting review 9' })).toBeVisible();
  await expect(page.locator('.gb-member-request-link')).toHaveCount(8);
  await main.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.locator('.gb-member-request-link')).toHaveCount(2);
  await main.getByRole('button', { name: 'Confirmed 1', exact: true }).click();
  await expect(page.getByLabel('Request status', { exact: true })).toHaveValue('confirmed');
  await expect(page.locator('.gb-member-request-link')).toHaveCount(1);
  await expect(page.locator('.gb-member-request-copy')).toContainText('2 items');
  const full = orders[0].orderNumber;
  for (const query of [full, 'BROWSER SYNTHETIC']) {
    await page.getByLabel('Search your requests').fill(query);
    await expect(page.locator('.gb-member-request-link')).toHaveCount(1);
  }
  await page.getByLabel('Search your requests').fill('no-match');
  await expect(main.getByRole('heading', { name: 'No matching requests' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.getByLabel('Sort requests').selectOption('oldest');
  await expect(page.locator('.gb-member-request-link').first()).toHaveAttribute('href', '/profile?request=' + orders[0]._id);
  await page.locator('.gb-member-request-link').first().click();
  await expect(main.getByRole('heading', { name: 'Request ' + full })).toBeVisible();
  await expect(main.getByText('Quantity 2', { exact: false })).toBeVisible();
  const whatsapp = main.getByRole('link', { name: 'Chat on WhatsApp' });
  await expect(whatsapp).toHaveAttribute('href', /wa.me/);
  const enquiry = new URL(await whatsapp.getAttribute('href'));
  expect(`${enquiry.origin}${enquiry.pathname}`).toBe('https://wa.me/919876543210');
  expect(enquiry.searchParams.get('text')).toBe(`Hi Groovy Bugz! I’d like to ask about my order request.\n\nRequest reference: ${full}\n\nMy enquiry:`);
  for (const [token, code] of [['other', 404], ['', 401], ['expired', 401]]) {
    expect((await request.get(api + '/api/orders/' + orders[0]._id, { headers: token ? { Authorization: 'Bearer ' + token } : {} })).status()).toBe(code);
  }
  expect((await request.get(api + '/api/orders/user/test-other', { headers: { Authorization: 'Bearer customer' } })).status()).toBe(403);
  expect((await request.get(api + '/api/orders', { headers: { Authorization: 'Bearer customer' } })).status()).toBe(403);
  expect((await request.put(api + '/api/orders/' + orders[0]._id + '/status', { headers: { Authorization: 'Bearer customer' }, data: { status: 'declined', expectedStatus: 'confirmed' } })).status()).toBe(403);
  await page.goto('/profile?request=invalid');
  await expect(main.getByRole('alert')).toBeVisible();
});
test('profile read-only, cancel, validation, persistence, failure, optional phone removal and sign-out', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Personal details', exact: true }).click();
  await expect(page.getByLabel('Display name')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Save profile', exact: true })).toBeDisabled();
  await page.getByLabel('Display name').fill('');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  expect(await page.getByLabel('Display name').evaluate(el => el.validity.valueMissing)).toBe(true);
  await page.getByLabel('Display name').fill('Discard me');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.gb-member-profile-values')).toContainText('Synthetic');
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await page.getByLabel('Display name').fill('Updated shopper');
  await page.getByLabel('Contact phone (optional)').fill('invalid');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Contact phone (optional)').fill('+919876543210');
  await page.route('**/api/users/profile-details', route => route.fulfill({ status: 503, json: { message: 'Synthetic save failure' } }));
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Synthetic save failure');
  await expect(page.getByLabel('Display name')).toHaveValue('Updated shopper');
  await page.unroute('**/api/users/profile-details');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Profile saved');
  await page.reload();
  await expect(page.locator('.gb-member-profile-values')).toContainText('Updated shopper');
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await page.getByLabel('Contact phone (optional)').fill('');
  await page.getByRole('button', { name: 'Save profile', exact: true }).click();
  await page.reload();
  await expect(page.locator('.gb-member-profile-values')).toContainText('Not provided');
  await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
  await expect(page.getByLabel('Contact phone (optional)')).toHaveValue('');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.gb-member-profile-signout')).toBeHidden();
  await page.locator('.gb-member-signout').click();
  await expect(page).toHaveURL('/');
  await page.goto('/profile');
  await expect(page).toHaveURL(/sign-in/);
});

test('historical multi-product records, missing image, loading, failure and retry states', async ({ page, request }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: 'Your next favourite starts here.' })).toBeVisible();
  const { id } = await (await request.post(api + '/__test/account-history')).json();
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/orders/user/**', async route => { await pending; await route.continue(); });
  await page.reload();
  await expect(page.getByText('Loading your requests…', { exact: true })).toBeVisible();
  release();
  await expect(page.locator('.gb-member-request-link')).toHaveCount(1);
  await page.unroute('**/api/orders/user/**');
  await expect(page.locator('.gb-member-request-copy')).toContainText('3 items');
  await expect(page.locator('.gb-member-request-copy')).toContainText('Historical · delivered');
  await expect(page.locator('.gb-member-image img')).toHaveCount(0);
  await page.locator('.gb-member-request-link').click();
  await expect(page.locator('.gb-member-items > li')).toHaveCount(2);
  await expect(page.getByText('Keep this disposable customization note intact.', { exact: true })).toBeVisible();
  await expect(page.locator('.gb-member-items')).toContainText('A4');
  await page.route('**/api/orders/user/**', route => route.fulfill({ status: 503, json: { message: 'Disposable list failure' } }));
  await page.goto('/profile');
  await expect(page.getByRole('alert')).toContainText('Disposable list failure');
  await page.unroute('**/api/orders/user/**');
  await page.getByRole('button', { name: 'Retry requests' }).click();
  await expect(page.locator('.gb-member-request-link')).toHaveAttribute('href', '/profile?request=' + id);
});
test('account responsive layouts at nine widths and new request navigation', async ({ page, request }, testInfo) => {
  await create(request);
  await login(page);
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(350); // Allow existing responsive display transitions to settle after resizing.
    const card = page.locator('.gb-member-request-link').first();
    await expect(card).toBeVisible();
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + .5 && getComputedStyle(el).position !== 'absolute').map(el => ({ tag: el.tagName, cls: el.className, right: el.getBoundingClientRect().right })))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const bounds = await card.boundingBox();
    expect(bounds.y).toBeLessThan(700);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    const padding = await page.getByLabel('Search your requests').evaluate(el => parseFloat(getComputedStyle(el).paddingLeft));
    expect(padding).toBeGreaterThanOrEqual(36);
    if (width <= 430) {
      const nav = await page.locator('.gb-member-nav').boundingBox();
      const heading = await page.locator('.gb-member-heading').boundingBox();
      expect(heading.y - nav.y - nav.height).toBeLessThan(25);
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
      await expect(page.getByLabel('Request status', { exact: true })).toBeVisible();
      await page.getByLabel('Request status', { exact: true }).selectOption('submitted');
      await expect(page.getByRole('button', { name: 'Awaiting review 1' })).toHaveAttribute('aria-pressed', 'true');
      await page.getByRole('button', { name: 'Filters', exact: true }).click();
    }
    if ([320, 390, 768, 1440].includes(width)) await page.screenshot({ path: testInfo.outputPath('account-' + width + '.png'), fullPage: true });
    const guestRequest = page.getByText('Add a guest request', { exact: true });
    await guestRequest.click();
    const addRequest = page.getByRole('button', { name: 'Add to My Requests', exact: true });
    await addRequest.focus();
    const totalRequests = page.getByRole('button', { name: 'Total requests 1', exact: true });
    await expect.poll(async () => {
      const [button, total] = await Promise.all([addRequest.boundingBox(), totalRequests.boundingBox()]);
      return total.y - (button.y + button.height);
    }).toBeGreaterThanOrEqual(16);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await guestRequest.click();
    await card.click();
    await expect(page.getByRole('heading', { name: /^Request GB-/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'My requests', exact: true }).last().click();
    await page.getByRole('button', { name: 'Personal details', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Edit profile', exact: true })).toBeVisible();
    if (width <= 430) {
      const edit = await page.getByRole('button', { name: 'Edit profile', exact: true }).boundingBox();
      const signout = await page.locator('.gb-member-profile-signout').boundingBox();
      expect(signout.y).toBeGreaterThanOrEqual(edit.y + edit.height + 16);
    } else await expect(page.locator('.gb-member-profile-signout')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.getByRole('button', { name: 'My requests', exact: true }).click();
  }
  await page.getByRole('link', { name: 'New request', exact: true }).click();
  await expect(page).toHaveURL('/shop');
});
