import { test, expect } from '@playwright/test';
import sharp from 'sharp';
let productId;
let pageErrors;
test.beforeEach(async ({ request, page, context }) => {
  pageErrors = []; page.on('pageerror', error => pageErrors.push(error.message));
  await context.route('**/*', route => /^http:\/\/127\.0\.0\.1:(5298|5299)\//u.test(route.request().url()) ? route.continue() : route.abort());
  const result = await request.post('http://127.0.0.1:5299/__test/reset'); productId = (await result.json()).productId;
});
test.afterEach(() => expect(pageErrors).toEqual([]));
test('guest request persists, failed notification remains visible, admin transitions/retry and logout are honest', async ({ page, request }) => {
  await page.goto(`/product/${productId}`);
  await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to request/i }).click();
  await page.goto('/cart');
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic browser customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await expect(page.getByText('Optional. Press Send in WhatsApp to share your saved request.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Order Sent/i })).toHaveCount(0);
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'Share this request on WhatsApp' }).click();
  await (await popupPromise).close();
  await expect(page.getByRole('status').filter({ hasText: 'Press Send in WhatsApp to finish sharing.' })).toBeVisible();
  const reference = await page.getByText(/^Reference:/).textContent();
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await page.goto('/admin/orders');
  // Identity fixture is in memory and resets on navigation; choose admin again.
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await expect(page.getByText('Synthetic browser customer', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'View request', exact: true }).click();
  const details = page.getByRole('article', { name: 'Request details' });
  await expect(details.getByRole('heading', { name: /Request details/ })).toBeFocused();
  await expect(details.getByText(/Browser synthetic tee/)).toBeVisible();
  await details.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(details.getByText('Request status: contacted')).toBeVisible();
  await request.post('http://127.0.0.1:5299/__test/retry-ready');
  await details.getByRole('button', { name: /Retry eligible notification/ }).click();
  await expect(details.getByText('The provider accepted the notification. Delivery is not verified.')).toBeVisible();
  await page.getByRole('button', { name: 'Test identity customer', exact: true }).click();
  await expect(page.getByText('Admin access required.', { exact: true })).toBeVisible();
  await expect(page.getByText('Synthetic browser customer', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Test identity guest', exact: true }).click();
  await expect(page.getByText('Synthetic browser customer', { exact: true })).toHaveCount(0);
  expect(reference).toContain('GB-');
});
test('save failure retains cart/form and retry recovers same idempotency key', async ({ page }) => {
  await page.goto(`/product/${productId}`); await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to request/i }).click(); await page.goto('/cart');
  await page.getByLabel('Your name', { exact: true }).fill('Retained synthetic customer'); await page.getByLabel('Phone with country code').fill('+919876543210');
  let firstKey; let calls = 0;
  await page.route('**/api/orders', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    const key = route.request().headers()['idempotency-key'];
    if (!calls++) { firstKey = key; const response = await route.fetch(); expect(response.status()).toBe(201); return route.abort('failed'); }
    expect(key).toBe(firstKey); return route.continue();
  });
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Service unavailable' })).toBeVisible();
  await expect(page.getByText('Browser synthetic tee', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Your name', { exact: true })).toHaveValue('Retained synthetic customer');
  await page.getByRole('button', { name: 'Retry request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible(); expect(calls).toBe(2);
});
test('admin populated search/filter/pagination, failed status feedback and availability controls', async ({ page, request }) => {
  for (let i = 0; i < 21; i++) {
    const response = await request.post('http://127.0.0.1:5299/api/orders', { headers: { Authorization: 'Bearer customer', 'Idempotency-Key': `browser-list-${String(i).padStart(20, '0')}` }, data: {
      items: [{ productId, quantity: 1, options: { size: 'M', fit: 'Regular Fit' } }], contact: { name: `SearchCase ${i}`, phone: '+919876543210' },
    } }); expect(response.status()).toBe(201);
  }
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'admin'));
  await page.goto('/admin/orders');
  await expect(page.getByRole('button', { name: 'View request', exact: true })).toHaveCount(20);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByRole('button', { name: 'View request', exact: true })).toHaveCount(1);
  await page.getByLabel('Search reference, customer or phone').fill('SearchCase 20');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('SearchCase 20', { exact: true })).toBeVisible();
  await page.getByLabel('Request status', { exact: true }).selectOption('confirmed');
  await expect(page.getByText('No requests match these filters.')).toBeVisible();
  await page.getByLabel('Request status', { exact: true }).selectOption('submitted');
  await page.getByRole('button', { name: 'View request', exact: true }).click();
  await page.route('**/api/orders/*/status', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic status failure' }) }));
  await page.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Request details' }).getByText('Request status: submitted')).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: 'Synthetic status failure' }).first()).toBeVisible();
  await page.unroute('**/api/orders/*/status');
  await page.route('**/api/orders/*/status', route => route.fulfill({ status: 200, json: {} }));
  await page.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Service unavailable' }).first()).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Product availability', exact: true }).click();
  await page.getByRole('button', { name: 'Set unavailable', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Allow requests', exact: true })).toBeVisible();
  expect((await (await request.get('http://127.0.0.1:5299/api/products/category/Tees')).json()).length).toBe(0);
});
test('new cart edits made while a request is saving survive durable acceptance', async ({ page }) => {
  await page.goto(`/product/${productId}`); await page.getByRole('button', { name: /Add to request/i }).click(); await page.goto('/cart');
  await page.getByLabel('Your name', { exact: true }).fill('Concurrent synthetic customer'); await page.getByLabel('Phone with country code').fill('+919876543210');
  let release, saved;
  const gate = new Promise(resolve => { release = resolve; }); const committed = new Promise(resolve => { saved = resolve; });
  await page.route('**/api/orders', async route => { const response = await route.fetch(); saved(); await gate; await route.fulfill({ response }); });
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click(); await committed;
  const saving = page.getByRole('status').filter({ hasText: 'Saving your request…' });
  await expect(saving).toBeVisible();
  await expect(saving.locator('.gb-bug-route')).toHaveCSS('animation-name', 'gb-track-walk');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(saving.locator('.gb-bug-route')).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Increase Browser synthetic tee', exact: true }).click(); release();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await expect(page.locator('.gb-bug-saved .gb-bug-route')).toHaveCSS('animation-name', 'none');
  await page.goto('/cart'); await expect(page.getByText(/Quantity: 2/)).toBeVisible();
});

test('mobile keyboard navigation and original and custom journeys retain the catalog selection', async ({ page, request }, testInfo) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'For the record. For your walls. For you.' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('mobile-home.png') });
  const menu = page.getByRole('button', { name: 'Open menu' });
  await menu.focus(); await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape'); await expect(menu).toBeFocused();
  await page.getByRole('link', { name: 'Explore designs' }).click();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Product type').selectOption('oversized-tee');
  await page.getByRole('button', { name: 'Show results' }).click();
  await page.getByRole('link', { name: /Synthetic Riff/ }).click();
  await expect(page.getByRole('heading', { name: 'Synthetic Riff', exact: true })).toBeVisible();
  await expect(page.getByLabel('Describe your idea or requested changes')).toHaveCount(0);
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('radio', { name: 'Black', exact: true }).check();
  await page.getByRole('button', { name: 'Add to request' }).click();
  await expect(page.getByText('Estimated item subtotal · ₹850–₹900')).toBeVisible();
  await expect(page.getByText('Shipping calculated separately. We confirm the final amount before payment.')).toBeVisible();
  await page.goto('/product/browser-riff');
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('radio', { name: 'Black', exact: true }).check();
  await page.getByRole('button', { name: 'Customize this design' }).click();
  await expect(page.getByRole('radio', { name: 'Black', exact: true })).toBeChecked();
  await page.getByLabel('Describe your idea or requested changes').fill('Synthetic edit');
  const reference = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#af3329' } }).png().toBuffer();
  await page.getByLabel('Reference images (optional)', { exact: true }).setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: reference });
  await page.getByRole('button', { name: 'Continue to request' }).click();
  await expect(page.getByText('Customization request · Synthetic edit · 1 reference image(s)')).toBeVisible();
  await expect(page.getByText('M · Black · 180 GSM', { exact: true })).toHaveCount(2);
  const customLine = page.getByRole('article').filter({ hasText: 'Customization request · Synthetic edit' });
  await page.getByRole('button', { name: 'Edit items', exact: true }).click();
  await customLine.getByRole('link', { name: 'Edit selection for Synthetic Riff Tee' }).click();
  await expect(page.getByLabel('Describe your idea or requested changes')).toHaveValue('Synthetic edit');
  await expect(page.getByText('Saved reference 1', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'L', exact: true }).check();
  await expect(page.getByRole('radio', { name: 'Black', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'White', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByText('L · White · 180 GSM', { exact: true })).toBeVisible();
  await expect(page.getByText('M · Black · 180 GSM', { exact: true })).toHaveCount(1);
  await expect(page.getByLabel('Delivery city', { exact: true })).toBeHidden();
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic artwork customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await page.goto('/admin/orders');
  await page.getByRole('button', { name: 'View request', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download reference 1/ }).click();
  expect((await download).suggestedFilename()).toBe('design-reference.jpg');
  await page.goto('/product/browser-badge');
  await expect(page.getByText('Released designs only', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Customize this design' })).toHaveCount(0);
});

test('shop search, compatible filters and return-to-result focus work together', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/shop?category=Tote+Bags');
  const type = page.getByLabel('Product type');
  await expect(type.getByRole('option', { name: 'Oversized T-Shirts', exact: true })).toHaveCount(0);
  await page.getByLabel('Search designs').fill('Record');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: '1 design for “Record”' })).toBeFocused();
  const result = page.getByRole('link', { name: /Synthetic Record Tote/ });
  await result.click();
  await page.getByRole('link', { name: 'Back to designs' }).click();
  await expect(page.getByLabel('Category')).toHaveValue('Tote Bags');
  await expect(page.getByLabel('Search designs')).toHaveValue('Record');
  await expect(result).toBeFocused();
});

test('shop shows attributes for the selected catalog scope and clears filters from the previous category', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/shop?category=Apparel&gsm=180');
  await page.getByRole('button', { name: 'More filters', exact: true }).click();
  await expect(page.getByLabel('Fabric weight (GSM)')).toHaveValue('180');
  await expect(page.getByLabel('Tote quality')).toHaveCount(0);
  const category = page.getByLabel('Category', { exact: true });
  await category.selectOption('Tote Bags');
  await expect(page.getByLabel('Tote quality')).toBeVisible();
  await expect(page.getByLabel('Fabric weight (GSM)')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.has('gsm')).toBe(false);
  await page.getByLabel('Tote quality').selectOption('Standard');
  await expect(page.getByRole('heading', { name: '1 design', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove filter: Standard' }).click();
  await expect(page.getByLabel('Tote quality')).toHaveValue('');
  await category.selectOption('Accessories');
  await page.getByLabel('Product type').selectOption('badge');
  await expect(page.getByLabel('Collection', { exact: true })).toBeVisible();
  for (const label of ['Colour', 'Fabric weight (GSM)', 'Tote quality', 'Customizable only']) await expect(page.getByLabel(label)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1 design', exact: true })).toBeVisible();
});

test('narrow mobile shop keeps filters compact, holds the grid steady and restores browser Back', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.setViewportSize({ width: 320, height: 568 });
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(url => url.pathname === '/api/products', async route => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response });
  }, { times: 1 });
  try {
    await page.goto('/shop?search=Synthetic');
    const filters = page.getByRole('button', { name: 'Filters', exact: true });
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    const grid = page.locator('.gb-card-grid');
    const gridTop = () => grid.evaluate(element => element.getBoundingClientRect().top);
    await expect(page.locator('.gb-vinyl-orbit')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const loadingTop = await gridTop();
    release();
    await expect(page.locator('.gb-product-card a').first()).toBeVisible();
    expect(Math.abs(await gridTop() - loadingTop)).toBeLessThan(4);
    const headerTop = await page.locator('.gb-header').evaluate(element => element.getBoundingClientRect().top);
    expect(loadingTop - headerTop).toBeLessThan(320);
    await filters.click();
    await expect(page.getByLabel('Category')).toBeVisible();
    await page.getByRole('button', { name: 'Show results' }).click();
    await expect(filters).toHaveAttribute('aria-expanded', 'false');
    const card = page.locator('.gb-product-card a').last();
    await card.scrollIntoViewIfNeeded();
    const savedY = await page.evaluate(() => scrollY);
    expect(savedY).toBeGreaterThan(0);
    await card.click();
    await expect(page.getByRole('link', { name: 'Back to designs' })).toBeVisible();
    await page.goBack();
    await expect(card).toBeFocused();
    expect(Math.abs(await page.evaluate(() => scrollY) - savedY)).toBeLessThan(4);
    expect(new URL(page.url()).searchParams.get('search')).toBe('Synthetic');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  } finally { release(); }
});

test('shop shows the vinyl and card skeletons only before results are available', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  let releaseInitial, releaseFilter;
  const initial = new Promise(resolve => { releaseInitial = resolve; });
  const filter = new Promise(resolve => { releaseFilter = resolve; });
  await page.route(url => url.pathname === '/api/products', async route => {
    const response = await route.fetch();
    await (new URL(route.request().url()).searchParams.has('search') ? filter : initial);
    await route.fulfill({ response });
  });
  try {
    await page.goto('/shop');
    await expect(page.getByRole('status').filter({ hasText: 'Loading designs…' })).toBeVisible();
    await expect(page.locator('.gb-card-grid[aria-hidden] .gb-product-card')).toHaveCount(4);
    await expect(page.getByRole('link', { name: 'Customize', exact: true })).toBeVisible();
    const orbit = page.locator('.gb-vinyl-orbit');
    await expect(orbit).toHaveCSS('animation-name', 'gb-vinyl-turn');
    const startingTransform = await orbit.evaluate(element => getComputedStyle(element).transform);
    await expect.poll(() => orbit.evaluate(element => getComputedStyle(element).transform)).not.toBe(startingTransform);
    releaseInitial();
    const result = page.getByRole('link', { name: /Synthetic Record Tote/ });
    await expect(result).toBeVisible();
    await expect(orbit).toHaveCount(0);
    await page.getByLabel('Search designs').fill('No matching synthetic design');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Updating designs…' })).toBeVisible();
    await expect(result).toBeVisible();
    await expect(orbit).toHaveCount(0);
    releaseFilter();
    await expect(page.getByText('No designs match this selection.')).toBeVisible();
  } finally { releaseInitial(); releaseFilter(); }
});

test('mobile loading follows each layout and preserves drafts already being filled in', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'customer'));
  let releaseProduct, releaseCart, releaseHistory;
  const product = new Promise(resolve => { releaseProduct = resolve; });
  const cart = new Promise(resolve => { releaseCart = resolve; });
  const history = new Promise(resolve => { releaseHistory = resolve; });
  const hold = gate => async route => { const response = await route.fetch(); await gate; await route.fulfill({ response }); };
  await page.route('**/api/products/browser-tote', hold(product));
  await page.route('**/api/orders/user/test-customer?*', hold(history));
  try {
    await page.goto('/product/browser-tote');
    await expect(page.locator('.gb-gallery-main').getByRole('status')).toHaveText('Loading product…');
    await expect(page.locator('.gb-vinyl-orbit')).toHaveCSS('animation-name', 'none');
    await expect(page.getByRole('link', { name: 'Back to designs' })).toBeVisible();
    releaseProduct();
    await expect(page.getByRole('heading', { name: 'Synthetic Record Tote' })).toBeVisible();
    await page.getByRole('combobox', { name: 'Quality' }).selectOption('Standard');
    await page.getByRole('button', { name: 'Add to request' }).click();
    await expect(page.getByText('Added to request cart', { exact: true })).toBeVisible();
    await page.route('**/api/cart/test-customer', hold(cart));
    await page.goto('/cart');
    await expect(page.getByRole('status').filter({ hasText: 'Loading your request cart…' })).toBeVisible();
    const name = page.getByLabel('Your name', { exact: true });
    const submit = page.getByRole('button', { name: 'Submit order request' });
    await name.fill('Synthetic draft during loading');
    await expect(submit).toBeDisabled();
    releaseCart();
    await expect(page.getByRole('heading', { name: 'Synthetic Record Tote' })).toBeVisible();
    await expect(name).toHaveValue('Synthetic draft during loading');
    await expect(submit).toBeEnabled();
    await page.goto('/profile');
    await expect(page.getByRole('status').filter({ hasText: 'Loading your requests…' })).toBeVisible();
    await expect(page.getByLabel('Display name')).toBeEditable();
    releaseHistory();
    await expect(page.getByText('No requests yet.')).toBeVisible();
    await expect(page.locator('.gb-vinyl-orbit')).toHaveCount(0);
  } finally { releaseProduct(); releaseCart(); releaseHistory(); }
});

test('policy video mounts on demand and leaves text available after a simulated playback failure', async ({ page }) => {
  const deliveryRequests = [];
  page.on('request', request => { if (/\.mux\.com\//u.test(request.url())) deliveryRequests.push(request.url()); });
  await page.goto('/faqs');
  await page.getByText('Why are orders prepaid?', { exact: true }).click();
  const explanation = page.getByText('You get the confirmed details', { exact: false });
  await expect(explanation).toBeVisible();
  await expect(page.locator('mux-player')).toHaveCount(0);
  expect(deliveryRequests).toEqual([]);
  await page.getByRole('button', { name: 'Watch our explanation' }).click();
  const player = page.locator('mux-player');
  await expect(player).toBeVisible();
  await expect(player).toHaveAttribute('preload', 'none');
  await expect(player).not.toHaveAttribute('autoplay', '');
  await player.dispatchEvent('error');
  await expect(page.getByText('Playback is unavailable. The explanation is above.')).toBeVisible();
  await expect(player).toHaveCount(0);
  await expect(explanation).toBeVisible();
  await page.getByRole('button', { name: 'Retry video' }).click();
  await expect(player).toBeVisible();
});

test('the same tote design shows the price and availability for the selected quality', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/product/browser-tote');
  await page.getByRole('combobox', { name: 'Quality' }).selectOption('Standard');
  await expect(page.getByText('₹350–₹400 indicative', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Quality' }).selectOption('Premium');
  await expect(page.getByText('₹450–₹500 indicative', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add to request' }).click();
  await expect(page.getByText('Black · Premium', { exact: true })).toBeVisible();
});

test('editing a signed-in selection merges matching selections in the saved cart', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'customer'));
  for (const colour of ['Black', 'White']) {
    await page.goto('/product/browser-riff');
    await page.getByRole('radio', { name: 'M', exact: true }).check();
    await page.getByRole('radio', { name: colour, exact: true }).check();
    await page.getByRole('button', { name: 'Add to request' }).click();
    await expect(page.getByRole('heading', { name: 'Review request' })).toBeVisible();
  }
  await page.getByRole('article').filter({ hasText: 'M · Black · 180 GSM' }).getByRole('link', { name: /Edit selection/ }).click();
  await page.getByRole('radio', { name: 'White', exact: true }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Review request' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.gb-cart-item')).toHaveCount(1);
  await expect(page.getByText('M · White · 180 GSM', { exact: true })).toBeVisible();
  await expect(page.getByText(/Quantity: 2/)).toBeVisible();
});

test('standalone customization falls back to eligible published designs and saves a brief', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/customise');
  const choices = page.getByLabel('Product type');
  await expect(choices).toBeVisible();
  await expect(choices.getByRole('option', { name: 'Badges', exact: true })).toHaveCount(0);
  await choices.selectOption('oversized-tee');
  await page.getByLabel('Find a design').fill('Riff');
  await page.getByRole('button', { name: 'Synthetic Riff Tee' }).click();
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('radio', { name: 'Black', exact: true }).check();
  await page.getByLabel('Describe your idea or requested changes').fill('Add a small gold detail.');
  await page.getByRole('button', { name: 'Continue to request' }).click();
  await expect(page.getByText('Add a small gold detail.')).toBeVisible();
});

test('archive card and editorial motion respond to reduced motion', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('.gb-archive-tote')).toHaveCSS('animation-name', 'gb-frame-arrive');
  const card = page.getByRole('link', { name: /Synthetic Riff/ });
  await card.focus();
  await expect(card.locator('img')).toHaveCSS('transform', 'matrix(1.025, 0, 0, 1.025, 0, 0)');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(card.locator('img')).toHaveCSS('transform', 'none');
  await expect(page.locator('.gb-archive-tote')).toHaveCSS('animation-name', 'none');
});

test('poster designs appear once and selecting a size on the product page updates the request', async ({ page, request }) => {
  const seed = await request.post('http://127.0.0.1:5299/__test/poster-formats');
  expect(await seed.json()).toEqual({ count: 22 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const collection = page.getByRole('link', { name: 'Posters A4 and 13 × 19 in' });
  await collection.scrollIntoViewIfNeeded();
  await expect.poll(() => collection.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await collection.click();
  await expect(page.getByRole('heading', { name: 'Posters', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '11 designs' })).toBeVisible();
  await expect(page.locator('.gb-product-card')).toHaveCount(11);
  await expect(page.getByRole('navigation', { name: 'Poster sizes' })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search designs' }).fill('Radiohead');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: '1 design for “Radiohead”' })).toBeVisible();
  await expect(page.locator('.gb-product-card')).toHaveCount(1);
  await page.getByRole('link', { name: /Radiohead Collage/ }).click();
  const a4 = page.getByRole('radio', { name: 'A4 Delivery across India' });
  const large = page.getByRole('radio', { name: '13 × 19 in Kolkata delivery only' });
  await expect(a4).toBeChecked();
  await expect(page.getByText('₹50–₹60 indicative', { exact: true })).toBeVisible();
  await large.check();
  await expect(page.getByText('₹75 item price', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add to request' }).click();
  await expect(page.getByRole('heading', { name: 'Review request' })).toBeVisible();
  await expect(page.getByText(/Estimated item subtotal.*₹75/)).toBeVisible();
  await expect(page.getByLabel('Delivery city for Kolkata-only posters')).toBeVisible();
  await page.getByRole('button', { name: 'Edit items', exact: true }).click();
  await page.getByRole('link', { name: /Edit selection for Radiohead Collage/ }).click();
  await expect(large).toBeChecked();
  await a4.check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/Estimated item subtotal.*₹50–₹60/)).toBeVisible();
  await expect(page.getByLabel('Delivery city for Kolkata-only posters')).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/shop?category=Posters');
  await expect(page.getByRole('heading', { name: '11 designs' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: '12 designs' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Radiohead Collage/ })).toHaveCount(1);
});

test('badge FAQ is explicit and a Kolkata poster request needs a local address rather than a PIN', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/faqs');
  await page.getByText('Can I customize badges?', { exact: true }).click();
  await expect(page.getByText('No. Badges cannot be customised. Choose from our released badge designs.')).toBeVisible();
  await page.goto('/product/browser-poster');
  await expect(page.getByText('Kolkata delivery only', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add to request' }).click();
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic poster customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByLabel('Delivery city for Kolkata-only posters').fill('Mumbai');
  await page.getByLabel('Delivery address in Kolkata').fill('Synthetic delivery address');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'only for delivery in Kolkata' })).toBeVisible();
  await page.getByLabel('Delivery city for Kolkata-only posters').fill('Kolkata');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
});

test('a failed upload check can be retried without clearing the customization brief', async ({ page }) => {
  await page.route('**/api/references', route => route.fulfill({ status: 503, json: { message: 'Synthetic upload check failure' } }), { times: 1 });
  await page.goto(`/product/${productId}?customize=true`);
  const brief = page.getByLabel('Describe your idea or requested changes');
  await brief.fill('Keep these changes');
  await expect(page.getByRole('alert').filter({ hasText: 'We couldn’t check image uploads' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry upload check' }).click();
  await expect(page.getByLabel('Reference images (optional)', { exact: true })).toBeVisible();
  await expect(brief).toHaveValue('Keep these changes');
});

test('a slower staff deep link cannot replace a newer request detail', async ({ page, request }) => {
  const orders = [];
  for (const name of ['Older linked request', 'Newly selected request']) {
    const response = await request.post('http://127.0.0.1:5299/api/orders', {
      headers: { Authorization: 'Bearer customer', 'Idempotency-Key': `browser-detail-${name.toLowerCase().replaceAll(' ', '-')}` },
      data: { items: [{ productId, quantity: 1, options: { size: 'M', fit: 'Regular Fit' } }], contact: { name, phone: '+919876543210' } },
    });
    expect(response.status()).toBe(201);
    orders.push((await response.json()).request);
  }
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route(`**/api/orders/${orders[0]._id}`, async route => {
    const response = await route.fetch();
    await gate;
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'admin'));
    await page.goto(`/admin/orders?request=${orders[0]._id}`);
    await expect(page.getByRole('status').filter({ hasText: 'Loading request details…' })).toBeVisible();
    await page.getByRole('article').filter({ hasText: 'Newly selected request' }).getByRole('button', { name: 'View request' }).click();
    const detail = page.getByRole('article', { name: 'Request details' });
    await expect(detail.getByText(/Customer: Newly selected request/)).toBeVisible();
    release();
    await page.unrouteAll({ behavior: 'wait' });
    await expect(detail.getByText(/Customer: Newly selected request/)).toBeVisible();
  } finally { release(); }
});

test('a staff alert opens the exact request after sign-in and a sign-in reload', async ({ page, request }) => {
  const orders = [];
  for (const name of ['Alert target', 'Newer unrelated request']) {
    const response = await request.post('http://127.0.0.1:5299/api/orders', {
      headers: { Authorization: 'Bearer customer', 'Idempotency-Key': `browser-alert-${name.toLowerCase().replaceAll(' ', '-')}` },
      data: { items: [{ productId, quantity: 1, options: { size: 'M', fit: 'Regular Fit' } }], contact: { name, phone: '+919876543210' } },
    });
    expect(response.status()).toBe(201);
    orders.push((await response.json()).request);
  }
  const emails = await (await request.get('http://127.0.0.1:5299/__test/staff-emails')).json();
  expect(emails).toHaveLength(2);
  const [email] = emails.filter(message => message.subject.endsWith(orders[0].orderNumber));
  expect(emails.filter(message => message.subject === email.subject)).toHaveLength(1);
  const link = new URL(email.text.trim().split('\n').at(-1));
  expect(link.origin).toBe('https://store.example.invalid');
  const target = link.pathname + link.search;
  expect(target).toBe(`/admin/orders?request=${orders[0]._id}`);
  const drawer = page.getByRole('article', { name: 'Request details' });

  await page.goto(target);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await page.reload();
  await page.getByRole('button', { name: 'Sign in as test admin' }).click();
  await expect(page).toHaveURL(url => url.pathname + url.search === target);
  await expect(drawer).toContainText(orders[0].orderNumber);
  await expect(drawer).not.toContainText(orders[1].orderNumber);
  await expect(drawer).toContainText('Accepted by provider. Inbox delivery is unverified.');
  await page.getByLabel('Email alert status').selectOption('accepted');
  await expect(page.getByRole('heading', { name: orders[0].orderNumber, exact: true })).toBeVisible();

  await page.goto(`/admin/orders?request=${orders[1]._id}`);
  await expect(drawer).toContainText(orders[1].orderNumber);

  await page.goto('/admin/orders?request=000000000000000000000001');
  await expect(page.getByRole('alert')).toContainText('Request not found');
  await page.goto('/admin/orders?request=invalid');
  await expect(page.getByRole('button', { name: 'Retry request details' })).toBeVisible();
  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Order requests' })).toBeVisible();
  await expect(drawer).toHaveCount(0);

  await page.getByRole('button', { name: 'Test identity customer', exact: true }).click();
  await page.goto(target);
  await expect(page.getByRole('alert')).toHaveText('Admin access required.');
  await expect(drawer).toHaveCount(0);
  await expect(page.getByText(orders[0].orderNumber, { exact: true })).toHaveCount(0);
});

test('sign-in discards unsafe staff return targets and keeps the normal fallback', async ({ page }) => {
  for (const target of ['https://example.invalid/admin/orders', '//example.invalid/admin/orders', '/admin/orders/../orders', '/admin/orders?request=%zz', '/shop']) {
    await page.goto('/sign-in?' + new URLSearchParams({ returnTo: target }));
    await page.getByRole('button', { name: 'Sign in as test admin' }).click();
    await expect(page).toHaveURL('/');
    await page.getByRole('button', { name: 'Test identity guest', exact: true }).click();
  }
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'Sign in as test admin' }).click();
  await expect(page).toHaveURL('/');
});
