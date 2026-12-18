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
test('guest selections merge on sign-in and an unavailable token preserves the account checkout', async ({ page, request }) => {
  const api = 'http://127.0.0.1:5299/api';
  const headers = { Authorization: 'Bearer customer' };
  const item = { productId, quantity: 2, options: { size: 'M', fit: 'Regular Fit' } };
  expect((await request.put(api + '/cart/test-customer', { headers, data: { revision: 0, items: [item] } })).ok()).toBeTruthy();
  expect((await request.post(api + '/users/profile-details', { headers, data: { firstName: 'Returning shopper', phone: '+919876543210' } })).ok()).toBeTruthy();
  await page.goto(`/product/${productId}`);
  await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to cart/i }).click();
  await expect(page.getByRole('link', { name: 'View cart', exact: true })).toBeVisible();
  await page.goto('/cart/review');
  await expect(page.getByText('Quantity: 1')).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/sign-in?returnTo=%2Fcart%2Freview');
  await page.route('**/api/cart/test-customer/guest-merge', async route => {
    const response = await route.fetch();
    expect(response.ok()).toBeTruthy();
    await route.abort('failed');
  }, { times: 1 });
  await page.getByRole('button', { name: 'Test identity customer', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Your guest selections are still saved');
  await page.getByRole('button', { name: 'Retry moving selections' }).click();
  await expect(page.getByText('Quantity: 3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry moving selections' })).toHaveCount(0);
  await expect(page.getByLabel('Your name', { exact: true })).toHaveValue('Returning shopper');
  await expect(page.getByLabel('Phone with country code')).toHaveValue('+919876543210');
  await page.reload();
  await expect(page.getByText('Quantity: 3')).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('fixture-token-failure', 'offline'));
  await page.getByRole('button', { name: 'Submit order request' }).click();
  await expect(page.getByRole('alert')).toContainText('Reconnect and try again');
  await expect(page.getByRole('link', { name: 'Sign in again' })).toHaveCount(0);
  expect((await (await request.get(api + '/orders', { headers: { Authorization: 'Bearer admin' } })).json()).orders).toHaveLength(0);
  await page.evaluate(() => sessionStorage.setItem('fixture-token-failure', 'missing'));
  await page.getByRole('button', { name: 'Retry request' }).click();
  await expect(page.getByRole('alert')).toContainText('Sign in again');
  expect((await (await request.get(api + '/orders', { headers: { Authorization: 'Bearer admin' } })).json()).orders).toHaveLength(0);
  await page.evaluate(() => sessionStorage.removeItem('fixture-token-failure'));
  await page.getByRole('button', { name: 'Retry request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await page.getByRole('link', { name: 'My Requests', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Total requests 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Test identity other', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Total requests 0' })).toBeVisible();
  await page.goto('/cart');
  await expect(page.getByText('Your cart is empty.')).toBeVisible();
  await page.getByRole('button', { name: 'Test identity guest', exact: true }).click();
  await expect(page.getByText('Your cart is empty.')).toBeVisible();
  await expect(page.getByText('Returning shopper')).toHaveCount(0);
});

test('guest confirmation offers optional registration and only a verified account can claim the request', async ({ page }) => {
  await page.goto(`/product/${productId}`);
  await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to cart/i }).click();
  await expect(page.getByRole('link', { name: 'View cart', exact: true })).toBeVisible();
  await page.goto('/cart/review');
  await page.getByLabel('Your name', { exact: true }).fill('Original guest');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  const id = new URL(page.url()).pathname.split('/').pop();
  const recovery = page.getByRole('button', { name: 'Copy private recovery code' });
  await expect(recovery).toBeHidden();
  await expect(page.getByText(/Share this reference if you contact us/)).toBeVisible();
  await page.getByText('Add this request to an account (optional)', { exact: true }).click();
  await expect(page.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', `/sign-up?returnTo=%2Forder-confirmation%2F${id}`);
  await expect(page.getByText(new RegExp(`^${id}\\.`))).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { sessionStorage.setItem('fixture-clipboard', value); } } });
  });
  await recovery.click();
  await expect(page.getByRole('status').filter({ hasText: 'Recovery code copied.' })).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem('fixture-clipboard') === `${key}.${sessionStorage.getItem(`request-access:${key}`)}`, id)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('Clipboard blocked'); } } });
  });
  await recovery.click();
  await expect(page.getByLabel('Copy this code manually')).toHaveValue(new RegExp(`^${id}\\.[\\w-]{43}$`));
  for (const width of [320, 540, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole('button', { name: 'Test identity other', exact: true }).click();
  await page.getByRole('button', { name: 'Add to My Requests' }).click();
  await expect(page.getByRole('alert')).toContainText('Verify the phone number');
  await page.getByRole('button', { name: 'Test identity customer', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add to My Requests' }).click();
  await expect(page).toHaveURL('/profile?request=' + id);
  await expect(page.getByRole('heading', { name: /^Request GB-/ })).toBeVisible();
  await expect(page.getByText('Original guest')).toBeVisible();
});

test('contact keeps the draft on failure and confirms a successful retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const keys = [];
  await page.route('**/api/contact', async route => {
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) await route.fulfill({ status: 503, json: { message: 'Please retry your note.' } });
    else await route.continue();
  });
  await page.goto('/contact');
  await page.getByRole('radio', { name: 'Share feedback' }).check();
  await expect(page.getByText(/something you wish we made/)).toBeVisible();
  const note = page.getByLabel('Your note');
  await note.fill('A size guide would help me choose my next tee.');
  await page.getByLabel('Your email address').fill('visitor@example.invalid');
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(page.getByRole('alert')).toContainText('Please retry your note.');
  await expect(note).toHaveValue('A size guide would help me choose my next tee.');
  await expect(page.getByRole('link', { name: 'Email us directly' })).toHaveAttribute('href', 'mailto:groovy.bugz1@gmail.com');
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(page.getByRole('status')).toContainText('Your note was submitted');
  await expect(note).toHaveValue('');
  expect(keys).toHaveLength(2);
  expect(keys[1]).toBe(keys[0]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('guest request persists, failed notification remains visible, admin transitions/retry and logout are honest', async ({ page, request }) => {
  await page.goto(`/product/${productId}`);
  await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to cart/i }).click();
  await expect(page.getByRole('link', { name: 'View cart', exact: true })).toBeVisible();
  await page.goto('/cart/review');
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic browser customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  const share = page.getByRole('link', { name: 'Send request on WhatsApp' });
  const shareInstructions = page.getByText('Press Send in WhatsApp to share your request with us.');
  await expect(share).toHaveAccessibleDescription('Press Send in WhatsApp to share your request with us.');
  const newRequestMessage = new URL(await share.getAttribute('href')).searchParams.get('text');
  expect(newRequestMessage).toContain('GROOVY BUGZ — NEW ORDER REQUEST');
  expect(newRequestMessage).toContain('REQUESTED ITEMS');
  await expect(page.getByRole('link', { name: 'Continue browsing' })).toBeEnabled();
  const desktop = page.viewportSize();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(share).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy request reference' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.setViewportSize(desktop);
  await expect(page.getByRole('heading', { name: /Order Sent/i })).toHaveCount(0);
  const popupPromise = page.waitForEvent('popup');
  await share.click();
  await (await popupPromise).close();
  await expect(shareInstructions).toBeVisible();
  await expect(page.getByText(/Press Send in WhatsApp/)).toHaveCount(1);
  const reference = await page.getByText(/^Request reference GB-/).textContent();
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await page.goto('/admin');
  // Identity fixture is in memory and resets on navigation; choose admin again.
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  const customerHeading = page.getByRole('heading', { name: 'Synthetic browser customer', exact: true });
  await expect(customerHeading).toBeVisible();
  await expect(page.getByText('Email alerts are configured for new requests.')).toBeVisible();
  await expect(page.getByRole('article').filter({ has: customerHeading }).getByText('Accepted by provider', { exact: true })).toBeVisible();
  const preview = page.getByRole('button', { name: 'View request', exact: true });
  await preview.scrollIntoViewIfNeeded();
  const listPosition = await page.evaluate(() => scrollY);
  await preview.click();
  const details = page.getByRole('article', { name: 'Request details' });
  await expect(page.getByRole('dialog', { name: 'Request details' })).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(listPosition);
  await page.keyboard.press('Escape');
  await expect(preview).toBeFocused();
  await preview.click();
  await expect(details.getByRole('heading', { name: /Request details/ })).toBeFocused();
  await expect(details.getByRole('heading', { name: 'Owner email alert' })).toBeVisible();
  await expect(details.getByText(/Browser synthetic tee/)).toBeVisible();
  await details.getByText('Add an internal note', { exact: true }).click();
  await details.getByLabel('Note for this status change').fill('Confirmed print placement by phone.');
  await details.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(details.getByRole('region', { name: 'Request status' }).getByText('Contacted', { exact: true })).toBeVisible();
  await expect(details.getByRole('status')).toHaveText('Request marked contacted');
  await details.getByRole('button', { name: 'Activity', exact: true }).click();
  await expect(details.getByRole('heading', { name: 'Activity', exact: true })).toBeFocused();
  await expect(details.getByText('Confirmed print placement by phone.')).toBeVisible({ timeout: 3000 });
  await request.post('http://127.0.0.1:5299/__test/retry-ready');
  await details.getByRole('button', { name: /Retry eligible notification/ }).click();
  await expect(details.getByText('The provider accepted the notification. Delivery is not verified.')).toBeVisible();
  // Simulate the identity changing outside the page while the modal has focus.
  await page.getByText('Test identity customer', { exact: true }).dispatchEvent('click');
  await expect(page.getByText('Admin access required.', { exact: true })).toBeVisible();
  await expect(page.getByText('Synthetic browser customer', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Test identity guest', exact: true }).click();
  await expect(page.getByText('Synthetic browser customer', { exact: true })).toHaveCount(0);
  expect(reference).toContain('GB-');
});
test('a narrow guest cart combines categories and submits one corrected request', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/cart/review');
  await expect(page.getByRole('link', { name: 'Explore designs' })).toBeVisible();
  await expect(page.getByLabel('Your name', { exact: true })).toHaveCount(0);
  for (const [index, slug] of ['browser-tote', 'browser-riff', 'browser-poster'].entries()) {
    const productPath = `/product/${slug}`;
    await page.goto(productPath);
    if (slug === 'browser-tote') await page.getByLabel('Quality').selectOption('Standard');
    if (slug === 'browser-riff') {
      await page.getByRole('radio', { name: 'M', exact: true }).check();
      await page.getByRole('radio', { name: 'Black', exact: true }).check();
    }
    if (slug === 'browser-poster') await page.getByLabel('Describe your idea or requested changes').fill('Add small text at the bottom');
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByRole('link', { name: `Request cart (${slug === 'browser-poster' ? 4 : index + 1})` })).toBeVisible();
    await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(productPath);
    if (slug === 'browser-riff') await expect(page.getByRole('radio', { name: 'Black', exact: true })).toBeChecked();
  }
  await page.getByRole('link', { name: 'Request cart (4)' }).click();
  await expect(page.getByRole('heading', { name: 'Your cart' })).toBeVisible();
  await page.reload();
  const items = page.getByRole('region', { name: 'Selected items' }).getByRole('article');
  await expect(items).toHaveCount(3);
  await expect(page.locator('.gb-cart-thumbnail')).toHaveCount(3);
  await expect(page.getByLabel('Your name', { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

  await page.getByRole('link', { name: 'Edit selection for Synthetic Record Tote' }).focus();
  await page.keyboard.press('Enter');
  await page.getByLabel('Quality').selectOption('Premium');
  await page.getByLabel('Quantity', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Your cart' })).toBeFocused();
  await expect(items).toHaveCount(3);
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await expect(page.getByRole('heading', { name: 'Contact and delivery' })).toBeFocused();
  const name = page.getByLabel('Your name', { exact: true });
  await name.fill('Synthetic mixed cart customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByLabel('Delivery city for Kolkata-only posters').fill('Mumbai');
  await page.getByLabel('Delivery address in Kolkata').fill('Synthetic test address');
  await page.getByRole('button', { name: 'Submit order request' }).click();
  const deliveryError = page.getByRole('alert').filter({ hasText: 'only for delivery in Kolkata' });
  await expect(deliveryError).toContainText('Synthetic Large Poster');
  await deliveryError.getByRole('link', { name: 'Edit cart' }).click();
  await page.getByRole('button', { name: 'Remove Synthetic Large Poster' }).click();
  await expect(items).toHaveCount(2);
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await expect(name).toHaveValue('Synthetic mixed cart customer');
  await expect(page.getByLabel('Phone with country code')).toHaveValue('+919876543210');
  await expect(page.getByLabel('Delivery city', { exact: true })).toHaveValue('Mumbai');
  await page.getByRole('button', { name: 'Submit order request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await expect(page.getByText(/^Request reference GB-/u)).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Request cart (0)' })).toBeVisible();
  const list = await request.get('http://127.0.0.1:5299/api/orders', { headers: { Authorization: 'Bearer admin' } });
  expect(list.ok()).toBe(true);
  const { orders } = await list.json();
  expect(orders).toHaveLength(1);
  await expect(page.getByText(/^Request reference GB-/u)).toContainText(orders[0].orderNumber);
  expect(orders[0].items).toEqual([
    expect.objectContaining({ name: 'Synthetic Record Tote', quantity: 2, options: expect.objectContaining({ quality: 'Premium', color: 'Black' }) }),
    expect.objectContaining({ name: 'Synthetic Riff Tee', quantity: 1, options: expect.objectContaining({ size: 'M', color: 'Black', gsm: '180' }) }),
  ]);
});

test('the cart confirmation and review handoff fit phone, tablet and desktop widths', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  for (const [width, height] of [[320, 740], [384, 854], [768, 1024], [1032, 1376], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: width === 320 ? 'reduce' : 'no-preference' });
    await page.goto('/product/browser-tote');
    await page.getByLabel('Quality').selectOption('Standard');
    const add = page.getByRole('button', { name: 'Add to cart' });
    await add.click();
    const viewCart = page.getByRole('link', { name: 'View cart' });
    const toast = page.locator('.gb-cart-toast');
    await expect(viewCart).toBeInViewport();
    await expect(toast.getByRole('button', { name: 'close' })).toBeInViewport();
    expect(await toast.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await viewCart.click();
    await expect(page.getByRole('heading', { name: 'Your cart' })).toBeVisible();
    const subtotal = page.getByRole('region', { name: 'Price estimate' });
    await expect(subtotal.getByText('Estimated item subtotal')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const next = page.getByRole('link', { name: 'Continue to request' });
    await next.focus();
    await page.keyboard.press('Enter');
    const details = page.getByRole('heading', { name: 'Contact and delivery' });
    await expect(details).toBeFocused();
    await expect.poll(async () => {
      const heading = await details.boundingBox();
      const nav = await page.locator('.gb-header').boundingBox();
      return heading.y >= nav.y + nav.height && heading.y + heading.height < height;
    }).toBe(true);
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Your name', { exact: true })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('save failure retains cart/form and retry recovers same idempotency key', async ({ page }) => {
  await page.goto(`/product/${productId}`); await page.getByLabel('Size', { exact: true }).selectOption('M');
  await page.getByRole('button', { name: /Add to cart/i }).click();
  await expect(page.getByRole('link', { name: 'View cart', exact: true })).toBeVisible();
  await page.goto('/cart/review');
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
test('admin requests load with an API version that predates email alert filtering', async ({ page, request }) => {
  const saved = await request.post('http://127.0.0.1:5299/api/orders', {
    headers: { Authorization: 'Bearer customer', 'Idempotency-Key': 'browser-older-api-compatibility' },
    data: { items: [{ productId, quantity: 1, options: { size: 'M', fit: 'Regular Fit' } }], contact: { name: 'Saved request from older API', phone: '+919876543210' } },
  });
  expect(saved.status()).toBe(201);
  const listQueries = [];
  await page.route(/\/api\/orders(?:\?|$)/u, async route => {
    const params = new URL(route.request().url()).searchParams;
    listQueries.push(Object.fromEntries(params));
    if (params.has('emailAlert')) return route.fulfill({ status: 400, json: { message: 'Unsupported field' } });
    const response = await route.fetch();
    const json = await response.json();
    delete json.supportsEmailAlertFilter;
    return route.fulfill({ response, json });
  });
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'admin'));
  await page.goto('/admin/orders');
  await expect(page.getByRole('heading', { name: 'Saved request from older API' })).toBeVisible();
  await expect(page.getByLabel('Email alert status', { exact: true })).toHaveCount(0);
  expect(listQueries[0]).toEqual({ page: '1', limit: '20' });
  await page.getByLabel('Request status', { exact: true }).selectOption('confirmed');
  await expect(page.getByText('No requests match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: 'Saved request from older API' })).toBeVisible();
  expect(listQueries.slice(-2)).toEqual([{ status: 'confirmed', page: '1', limit: '20' }, { page: '1', limit: '20' }]);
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
  await page.getByLabel('Email alert status', { exact: true }).selectOption('attention');
  await expect(page.getByText('No requests match these filters.')).toBeVisible();
  await page.getByLabel('Email alert status', { exact: true }).selectOption('accepted');
  await page.getByRole('button', { name: 'View request', exact: true }).click();
  await page.route('**/api/orders/*/status', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'Synthetic status failure' }) }));
  await page.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Request status' }).getByText('Submitted', { exact: true })).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: 'Synthetic status failure' }).first()).toBeVisible();
  await page.unroute('**/api/orders/*/status');
  await page.route('**/api/orders/*/status', route => route.fulfill({ status: 200, json: {} }));
  await page.getByRole('button', { name: 'Set contacted', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Service unavailable' }).first()).toBeVisible();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close details' }).click();
  await page.getByRole('button', { name: 'Product availability', exact: true }).click();
  await page.getByRole('button', { name: 'Set unavailable', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Allow requests', exact: true })).toBeVisible();
  const toast = page.getByRole('status').filter({ hasText: 'Requests paused' });
  await expect(toast).toContainText('Browser synthetic tee now appears as out of stock.');
  await expect(toast).toHaveCSS('background-color', 'rgb(35, 30, 41)');
  expect((await (await request.get('http://127.0.0.1:5299/api/products/category/Tees')).json()).length).toBe(0);
  await page.getByRole('button', { name: 'Test identity customer', exact: true }).click();
  await page.getByRole('link', { name: 'Back to storefront' }).click();
  await page.getByRole('link', { name: 'Shop', exact: true }).click();
  const listing = page.getByRole('link', { name: /Browser synthetic tee/ });
  await expect(listing.getByText('Out of stock', { exact: true })).toBeVisible();
  await listing.click();
  await expect(page.getByRole('heading', { name: 'Out of stock', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toHaveCount(0);
  const restored = await request.patch(`http://127.0.0.1:5299/api/products/${productId}/stock`, {
    headers: { Authorization: 'Bearer admin' }, data: { inStock: true },
  });
  expect(restored.ok()).toBe(true);
  await page.getByRole('button', { name: 'Check stock again' }).click();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'Out of stock', exact: true })).toHaveCount(0);
});
test('product availability searches the full catalog and shows photos or placeholders', async ({ page, request }) => {
  const api = 'http://127.0.0.1:5299/api/products';
  const records = await Promise.all(Array.from({ length: 20 }, (_, index) => request.post(api, {
    headers: { Authorization: 'Bearer admin' },
    data: {
      name: index ? `Inventory test poster ${index}` : 'Missing sample photo', description: 'Inventory fixture',
      category: 'Posters', price: 75, image: index ? '/images/logo.jpg' : '/images/missing-sample-photo.webp', inStock: index !== 0,
    },
  })));
  expect(records.every(record => record.ok())).toBe(true);

  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'admin'));
  await page.goto('/admin/orders');
  await page.getByRole('button', { name: 'Product availability', exact: true }).click();
  await expect(page.getByText('21 products', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Browser synthetic tee', exact: true })).toHaveCount(0);
  const search = page.getByRole('searchbox', { name: 'Search products' });
  await search.fill('BROWSER SYNTHETIC');
  await search.press('Enter');
  await expect(page.getByText('1 product', { exact: true })).toBeVisible();
  const tee = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Browser synthetic tee', exact: true }) });
  await expect(tee.getByRole('img', { name: 'Browser synthetic tee' })).toBeVisible();
  await expect.poll(() => tee.getByRole('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);

  await page.getByLabel('Category', { exact: true }).selectOption('Posters');
  await expect(page.getByText('No products match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(search).toHaveValue('');
  await page.getByLabel('Category', { exact: true }).selectOption('Posters');
  await page.getByLabel('Availability', { exact: true }).selectOption('unavailable');
  const missing = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Missing sample photo', exact: true }) });
  await expect(missing.getByText('No photo', { exact: true })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(1);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(missing.getByRole('button', { name: 'Allow requests' })).toBeVisible();
  }
  await missing.getByRole('button', { name: 'Allow requests' }).click();
  await expect(page.getByText('No products match these filters.')).toBeVisible();
});

test('product filters work when the admin API only accepts pagination', async ({ page }) => {
  const catalog = Array.from({ length: 100 }, (_, index) => ({
    _id: String(index), name: `Legacy Poster ${index}`, category: 'Posters', inStock: true,
  }));
  catalog.push(
    { _id: 'legacy-tote', name: 'Legacy Tote', designName: 'Electric Bloom', category: 'Tote Bags', inStock: false },
    { _id: 'legacy-pouch', name: 'Legacy Pouch', category: 'Pouch Bags', upcoming: true },
  );
  const requests = [];
  let forbidden = false;
  await page.route(/\/api\/products\/admin\/all(?:\?|$)/u, route => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(Object.fromEntries(params));
    if (forbidden) return route.fulfill({ status: 403, json: { message: 'Admin access required' } });
    if ([...params.keys()].some(key => key !== 'page' && key !== 'limit')) return route.fulfill({ status: 400, json: { message: 'Unsupported field' } });
    const currentPage = Number(params.get('page'));
    const limit = Number(params.get('limit'));
    return route.fulfill({ json: {
      products: catalog.slice((currentPage - 1) * limit, currentPage * limit),
      pagination: { currentPage, totalProducts: catalog.length, totalPages: Math.ceil(catalog.length / limit) },
    } });
  });
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'admin'));
  await page.goto('/admin/orders');
  await page.getByRole('button', { name: 'Product availability', exact: true }).click();
  await expect(page.getByText('102 products', { exact: true })).toBeVisible();
  await page.getByLabel('Category', { exact: true }).selectOption('Tote Bags');
  await expect(page.getByRole('heading', { name: 'Legacy Tote', exact: true })).toBeVisible();
  expect(requests.slice(-3)).toEqual([{ category: 'Tote Bags', page: '1', limit: '20' }, { page: '1', limit: '100' }, { page: '2', limit: '100' }]);
  await page.getByLabel('Availability', { exact: true }).selectOption('available');
  await expect(page.getByText('No products match these filters.')).toBeVisible();
  await page.getByLabel('Availability', { exact: true }).selectOption('unavailable');
  const search = page.getByRole('searchbox', { name: 'Search products' });
  await search.fill('electric bloom');
  await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'Legacy Tote', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(page.getByText('102 products', { exact: true })).toBeVisible();
  forbidden = true;
  requests.length = 0;
  await page.getByLabel('Category', { exact: true }).selectOption('Pouch Bags');
  await expect(page.getByRole('alert')).toContainText('Admin access required');
  expect(requests).toEqual([{ category: 'Pouch Bags', page: '1', limit: '20' }]);
});

test('new cart edits made while a request is saving survive durable acceptance', async ({ page }) => {
  await page.goto(`/product/${productId}`); await page.getByRole('button', { name: /Add to cart/i }).click();
  await expect(page.getByRole('link', { name: 'View cart', exact: true })).toBeVisible();
  await page.goto('/cart/review');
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
  await page.getByRole('link', { name: 'Edit cart' }).click();
  await page.getByRole('button', { name: 'Increase Browser synthetic tee', exact: true }).click();
  await expect(page.getByText(/Quantity: 2/)).toBeVisible();
  release();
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
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByRole('region', { name: 'Price estimate' }).getByText('₹850–₹900', { exact: true })).toBeVisible();
  await expect(page.getByText('Shipping is calculated separately. We’ll confirm the final amount before sharing prepayment instructions.')).toBeVisible();
  await page.goto('/product/browser-riff');
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await page.getByRole('radio', { name: 'Black', exact: true }).check();
  await page.getByRole('radio', { name: 'Personalise this design' }).check();
  await expect(page.getByRole('radio', { name: 'Black', exact: true })).toBeChecked();
  await page.getByLabel('Describe your idea or requested changes').fill('Synthetic edit');
  const reference = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#af3329' } }).png().toBuffer();
  await page.getByLabel('Reference images (optional)', { exact: true }).setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: reference });
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByText('1 reference image', { exact: true })).toBeVisible();
  await expect(page.getByText('Oversized Fit · M · Black · 180 GSM', { exact: true })).toHaveCount(2);
  const customLine = page.getByRole('article').filter({ hasText: 'Synthetic edit' });
  await customLine.getByRole('link', { name: 'Edit selection for Synthetic Riff Tee' }).click();
  await expect(page.getByLabel('Describe your idea or requested changes')).toHaveValue('Synthetic edit');
  await expect(page.getByText('Saved reference 1', { exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'L', exact: true }).check();
  await expect(page.getByRole('radio', { name: 'Black', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'White', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect(page.getByText('Oversized Fit · L · White · 180 GSM', { exact: true })).toBeVisible();
  await expect(page.getByText('Oversized Fit · M · Black · 180 GSM', { exact: true })).toHaveCount(1);
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await expect(page.getByLabel('Delivery city', { exact: true })).toBeHidden();
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic artwork customer');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Test identity admin', exact: true }).click();
  await page.goto('/admin/orders');
  await page.getByRole('button', { name: 'View request', exact: true }).click();
  const requestDialog = page.getByRole('dialog', { name: 'Request details' });
  const closeDetails = requestDialog.getByRole('button', { name: 'Close details' });
  await expect(closeDetails).toBeInViewport();
  await requestDialog.getByRole('button', { name: 'Customer', exact: true }).click();
  await expect(requestDialog.getByRole('heading', { name: 'Customer and delivery' })).toBeFocused();
  await expect(requestDialog.getByRole('link', { name: 'Call customer' })).toHaveAttribute('href', 'tel:+919876543210');
  expect(await requestDialog.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth)).toBe(true);
  await expect(closeDetails).toBeInViewport();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Download reference 1/ }).click();
  expect((await download).suggestedFilename()).toBe('design-reference.jpg');
  await page.goto('/product/browser-badge');
  await expect(page.getByText('Released designs only', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Personalise this design' })).toHaveCount(0);
});

test('Apparel shows Product type with one or several published clothing types', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/shop?category=Apparel');
  const category = page.getByLabel('Category', { exact: true });
  const type = page.getByLabel('Product type', { exact: true });
  await expect(category).toHaveValue('Apparel');
  await expect(category.getByRole('option', { name: 'Tees', exact: true })).toHaveCount(0);
  await expect(category.getByRole('option', { name: 'Crop Tops', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();
  await expect(type.getByRole('option', { name: 'All product types', exact: true })).toHaveCount(1);
  await expect(type.getByRole('option', { name: 'Oversized T-shirts', exact: true })).toHaveCount(1);
  await type.selectOption('oversized-tee');
  await expect(page.getByRole('heading', { name: 'Oversized T-shirts', exact: true })).toBeVisible();
  await type.selectOption('');
  await expect(page.getByRole('heading', { name: 'Apparel', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'More filters' }).click();
  await expect(page.getByLabel('Fabric weight (GSM)')).toBeVisible();
  await page.goto('/tees?type=oversized-tee');
  await expect(page.getByRole('heading', { name: 'Oversized T-shirts' })).toBeVisible();
  await expect(type).toHaveValue('oversized-tee');
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();

  await request.post('http://127.0.0.1:5299/__test/reset');
  const newShowcase = await request.post('http://127.0.0.1:5299/__test/showcase?withCropTop=true');
  expect(newShowcase.ok()).toBeTruthy();
  await page.goto('/shop?category=Apparel');
  await expect(type.getByRole('option', { name: 'Oversized T-shirts', exact: true })).toHaveCount(1);
  await type.selectOption('crop-top');
  await expect(page.getByRole('heading', { name: 'Crop Tops' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Synthetic Crop Top/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toHaveCount(0);
});
test('shop repairs invalid links and page numbers while keeping valid search and price filters', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/shop?category=unknown&type=made-up&maxPrice=free&page=zero&search=Synthetic');
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();
  await expect(page).toHaveURL(/\/shop\?search=Synthetic$/u);

  await page.goto('/shop?category=Apparel&type=badge&maxPrice=875&page=99');
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();
  await expect(page).toHaveURL(/\/shop\?category=Apparel&maxPrice=875$/u);
  await page.getByRole('button', { name: 'More filters', exact: true }).click();
  await expect(page.getByLabel('Maximum starting price')).toHaveValue('875');
  await page.getByRole('searchbox', { name: 'Search designs' }).fill('No such design');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Clear search', exact: true }).click();
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();
  await expect(page.getByLabel('Maximum starting price')).toHaveValue('875');
});

test('shop keeps valid selections during a filter options outage and recovers on retry', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.route(url => url.pathname === '/api/products/facets', route => route.fulfill({ status: 503, json: {} }), { times: 1 });
  await page.goto('/shop?category=Apparel&color=White');
  await expect(page.getByRole('button', { name: 'Retry filters' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove filter: White' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '1 design', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Synthetic Riff/ })).toBeVisible();
  await page.getByRole('button', { name: 'Retry filters' }).click();
  await expect(page.getByLabel('Product type')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry filters' })).toHaveCount(0);
  await expect(page).toHaveURL(/\?category=Apparel&color=White$/u);
});

test('shop search, compatible filters and return-to-result focus work together', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/shop?category=Tote+Bags&type=tote');
  await expect(page).toHaveURL(/\?category=Tote\+Bags$/u);
  await expect(page.getByLabel('Product type', { exact: true })).toHaveCount(0);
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
  await page.getByLabel('Colour', { exact: true }).selectOption('Black');
  await expect(page.getByText('No designs match this selection.')).toBeVisible();
  await page.getByRole('button', { name: 'Remove filter: Black' }).click();
  await expect(page.getByRole('heading', { name: '1 design', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove filter: Standard' }).click();
  await expect(page.getByLabel('Tote quality')).toHaveValue('');
  await category.selectOption('Accessories');
  await page.getByLabel('Product type').selectOption('badge');
  await expect(page.getByLabel('Collection', { exact: true })).toBeVisible();
  for (const label of ['Colour', 'Fabric weight (GSM)', 'Tote quality', 'Customizable only']) await expect(page.getByLabel(label)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '1 design', exact: true })).toBeVisible();
});

test('pouch category omits the redundant Product type filter', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase?withPouch=true');
  await page.goto('/pouch-bags?type=pouch');
  await expect(page).toHaveURL(/\/pouch-bags$/u);
  await expect(page.getByRole('link', { name: /Synthetic Pouch/ })).toBeVisible();
  await expect(page.getByLabel('Product type', { exact: true })).toHaveCount(0);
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

test('phone filters give category and product type full-width rows without overflow', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.setViewportSize({ width: 384, height: 800 });
  await page.goto('/shop?category=Accessories');
  await page.getByRole('button', { name: /^Filters/ }).click();
  const category = page.getByLabel('Category', { exact: true });
  const type = page.getByLabel('Product type', { exact: true });
  await expect(type).toBeVisible();
  await page.getByRole('button', { name: 'More filters' }).click();
  const price = page.getByLabel('Maximum starting price');
  await expect(price).toBeVisible();

  for (const width of [320, 360, 384, 390, 412, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const categoryBox = await category.boundingBox();
    const typeBox = await type.boundingBox();
    const priceBox = await price.boundingBox();
    expect(typeBox.y).toBeGreaterThan(categoryBox.y + categoryBox.height);
    expect(typeBox.x).toBeCloseTo(categoryBox.x, 0);
    expect(typeBox.width).toBeCloseTo(categoryBox.width, 0);
    expect(priceBox.width).toBeCloseTo(categoryBox.width, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }

  await page.getByRole('button', { name: 'Show results' }).click();
  await expect(category).toBeHidden();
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
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
    await page.route('**/api/cart/test-customer', hold(cart));
    await page.goto('/cart/review');
    await expect(page.getByRole('status').filter({ hasText: 'Loading your cart…' })).toBeVisible();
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
    await page.getByRole('button', { name: 'Personal details', exact: true }).click();
    await page.getByRole('button', { name: 'Edit profile', exact: true }).click();
    await expect(page.getByLabel('Display name')).toBeEditable();
    releaseHistory();
    await page.getByRole('button', { name: 'My requests', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Your next favourite starts here.' })).toBeVisible();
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
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByText('Black · Premium', { exact: true })).toBeVisible();
});

test('editing a signed-in selection merges matching selections in the saved cart', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'customer'));
  for (const colour of ['Black', 'White']) {
    await page.goto('/product/browser-riff');
    await page.getByRole('radio', { name: 'M', exact: true }).check();
    await page.getByRole('radio', { name: colour, exact: true }).check();
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
    await expect(page).toHaveURL('/product/browser-riff');
  }
  await page.getByRole('link', { name: 'View cart' }).click();
  await page.getByRole('article').filter({ hasText: 'M · Black · 180 GSM' }).getByRole('link', { name: /Edit selection/ }).click();
  await page.getByRole('radio', { name: 'White', exact: true }).check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('heading', { name: 'Your cart' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.gb-cart-item')).toHaveCount(1);
  await expect(page.getByText('Oversized Fit · M · White · 180 GSM', { exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page).toHaveURL('/customise');
  await page.getByRole('link', { name: 'View cart' }).click();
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
  const price = page.getByLabel('Maximum starting price');
  const moreFilters = page.getByRole('button', { name: /^(More|Fewer) filters$/ });
  await expect(price).toBeHidden();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await expect(page.getByLabel('Collection')).toBeVisible();
  await expect(page.getByLabel('Customizable only')).toBeVisible();
  await expect(price).toBeVisible();
  await expect(moreFilters).toHaveCount(0);
  await expect(page.getByLabel('Product type')).toHaveCount(0);
  await price.selectOption('200');
  await expect(page).toHaveURL(/maxPrice=200/);
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click();
  await expect(price).toHaveValue('');
  await page.getByRole('button', { name: 'Show results', exact: true }).click();
  await expect(price).toBeHidden();
  await expect(page.getByRole('heading', { name: '11 designs' })).toBeFocused();
  await page.getByRole('searchbox', { name: 'Search designs' }).fill('Radiohead');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: '1 design for “Radiohead”' })).toBeVisible();
  await expect(page.locator('.gb-product-card')).toHaveCount(1);
  await page.getByRole('link', { name: /Radiohead Collage/ }).click();
  const a4 = page.getByRole('radio', { name: 'A4 Delivery across India' });
  const large = page.getByRole('radio', { name: '13 × 19 in Kolkata delivery only Custom order only' });
  await expect(a4).toBeChecked();
  await expect(page.getByText('₹50 item price', { exact: true })).toBeVisible();
  await large.check();
  await expect(page.getByText('₹75 item price', { exact: true })).toBeVisible();
  await page.getByLabel('Describe your idea or requested changes').fill('Add a caption to the design');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByRole('region', { name: 'Price estimate' }).getByText('₹150', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await expect(page.getByLabel('Delivery city for Kolkata-only posters')).toBeVisible();
  await page.getByRole('link', { name: 'Edit cart' }).click();
  await page.getByRole('link', { name: /Edit selection for Radiohead Collage/ }).click();
  await expect(large).toBeChecked();
  await a4.check();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('region', { name: 'Price estimate' }).getByText('₹120', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await expect(page.getByLabel('Delivery city for Kolkata-only posters')).toHaveCount(0);

  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/posters');
  await expect(page.getByLabel('Collection')).toBeVisible();
  await expect(price).toBeVisible();
  await expect(moreFilters).toHaveCount(0);
  await page.goto('/shop?category=Posters');
  await expect(page.getByRole('heading', { name: '11 designs' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: '12 designs' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Radiohead Collage/ })).toHaveCount(1);
  const matching = await request.get('http://127.0.0.1:5299/api/products?category=Posters&search=Radiohead');
  const formats = (await matching.json()).products;
  const largeFormat = formats.find(format => format.productType === 'large-poster');
  const smallFormat = formats.find(format => format.productType === 'a4-poster');
  const setUnavailable = format => request.patch(`http://127.0.0.1:5299/api/products/${format._id}/stock`, {
    headers: { Authorization: 'Bearer admin' }, data: { inStock: false },
  });
  expect((await setUnavailable(largeFormat)).ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/posters');
  const poster = page.getByRole('link', { name: /Radiohead Collage/ });
  await expect(poster.getByText('Out of stock', { exact: true })).toHaveCount(0);
  await poster.click();
  await large.check();
  await expect(page.getByLabel('Quantity', { exact: true })).toHaveValue('2');
  await expect(page.getByText('Minimum 2 per custom design.')).toBeVisible();
  await expect(page.getByText('₹75 item price', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await a4.check();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  expect((await setUnavailable(smallFormat)).ok()).toBe(true);
  await page.goto('/posters');
  await expect(poster).toHaveCount(1);
  await expect(poster.getByText('Custom order only', { exact: true })).toBeVisible();
});

test('badge FAQ is explicit and a Kolkata poster request needs a local address rather than a PIN', async ({ page, request }) => {
  await request.post('http://127.0.0.1:5299/__test/showcase');
  await page.goto('/faqs');
  await page.getByText('Can I customize badges?', { exact: true }).click();
  await expect(page.getByText('No. Badges cannot be customised. Choose from our released badge designs.')).toBeVisible();
  await page.goto('/product/browser-poster');
  await expect(page.getByText('Kolkata delivery only', { exact: true })).toBeVisible();
  await page.getByLabel('Describe your idea or requested changes').fill('Use a navy background');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await page.getByRole('link', { name: 'Continue to request' }).click();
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

test('out-of-stock MDF keychains show custom pricing and enforce the minimum through guest checkout', async ({ page, request }) => {
  const api = 'http://127.0.0.1:5299/api';
  await request.post('http://127.0.0.1:5299/__test/showcase?withKeychain=true');
  await page.goto('/product/browser-keychain');
  await expect(page.getByText('₹60 item price', { exact: true })).toBeVisible();
  const keychain = await (await request.get(api + '/products/browser-keychain')).json();
  const stockChange = await request.patch(`${api}/products/${keychain._id}/stock`, {
    headers: { Authorization: 'Bearer admin' }, data: { inStock: false },
  });
  expect(stockChange.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText('₹75 item price', { exact: true })).toBeVisible();
  const quantity = page.getByLabel('Quantity', { exact: true });
  await expect(quantity).toHaveValue('2');
  await page.getByLabel('Describe your idea or requested changes').fill('Add my initials to the back');
  await quantity.fill('1');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  expect(await quantity.evaluate(input => input.validity.rangeUnderflow)).toBe(true);
  await expect(page.getByRole('link', { name: 'Request cart (0)' })).toBeVisible();
  await quantity.fill('2');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByRole('button', { name: 'Decrease Synthetic MDF Keychain' })).toBeDisabled();
  await expect(page.getByRole('region', { name: 'Price estimate' }).getByText('₹150', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await page.getByLabel('Your name', { exact: true }).fill('Keychain guest');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  const { orders } = await (await request.get(api + '/orders', { headers: { Authorization: 'Bearer admin' } })).json();
  expect(orders[0].items[0]).toMatchObject({ price: 75, quantity: 2, mode: 'custom', totalPrice: 150 });
});

test('a personalised large poster can be added when an older signed-in cart line needs updating', async ({ page, request }) => {
  const host = 'http://127.0.0.1:5299';
  await request.post(host + '/__test/poster-formats');
  await page.addInitScript(() => sessionStorage.setItem('fixture-role', 'customer'));
  await page.goto('/product/haal-e-dil-poster-a4');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
  const original = await (await request.get(host + '/api/products/haal-e-dil-poster-a4')).json();
  const change = await request.patch(`${host}/api/products/${original._id}/stock`, {
    headers: { Authorization: 'Bearer admin' }, data: { inStock: false },
  });
  expect(change.ok()).toBeTruthy();

  await page.goto('/product/haal-e-dil-poster-13x19');
  await expect(page.getByRole('radio', { name: 'Personalise this design' })).toBeChecked();
  const quantity = page.getByLabel('Quantity', { exact: true });
  await expect(quantity).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Decrease quantity' })).toBeDisabled();
  await page.getByLabel('Describe your idea or requested changes').fill('Use a shorter caption');
  const saveFailure = 'Choose at least 2 for this custom selection.';
  const cartRoute = '**/api/cart/test-customer';
  await page.route(cartRoute, async route => {
    if (route.request().method() !== 'PUT') return route.continue();
    return route.fulfill({ status: 422, json: { message: saveFailure } });
  });
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.locator('.gb-product-form').getByRole('alert')).toContainText(saveFailure);
  await expect(page.getByRole('alert').filter({ hasText: saveFailure })).toHaveCount(1);
  await expect(page.getByLabel('Describe your idea or requested changes')).toHaveValue('Use a shorter caption');
  await page.unroute(cartRoute);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.getByText('Haal-e-Dil A4 Poster is custom-only.', { exact: false })).toBeVisible();
  await expect(page.getByText('Use a shorter caption', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Continue to request' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove Haal-e-Dil A4 Poster' }).click();
  await expect(page.getByRole('link', { name: 'Continue to request' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Price estimate' }).getByText('₹150', { exact: true })).toBeVisible();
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
  const target = `/admin/orders?request=${orders[0]._id}`;
  const drawer = page.getByRole('dialog', { name: 'Request details' });

  await page.goto(target);
  await expect(page).toHaveURL(/\/sign-in\?/);
  await page.reload();
  await page.getByRole('button', { name: 'Sign in as test admin' }).click();
  await expect(page).toHaveURL(url => url.pathname + url.search === target);
  await expect(drawer).toContainText(orders[0].orderNumber);
  await expect(drawer).not.toContainText(orders[1].orderNumber);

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
    const customer = detail.getByRole('region', { name: 'Customer and delivery' });
    await expect(customer.getByText('Newly selected request', { exact: true })).toBeVisible();
    release();
    await page.unrouteAll({ behavior: 'wait' });
    await expect(customer.getByText('Newly selected request', { exact: true })).toBeVisible();
  } finally { release(); }
});
