import { expect, test } from '@playwright/test';

const host = 'http://127.0.0.1:5299';
const guide = page => page.getByRole('button', { name: 'Size guide', exact: true });
const fitFilter = page => page.getByRole('combobox', { name: 'Product type', exact: true });

async function expectNoPageOverflow(page) {
  const layout = await page.evaluate(() => {
    const viewport = window.innerWidth;
    const pageWidth = document.documentElement.scrollWidth;
    const overflowing = pageWidth <= viewport ? [] : [...document.querySelectorAll('body *')].flatMap(element => {
      const { left, right } = element.getBoundingClientRect();
      if (right <= viewport && left + element.scrollWidth <= viewport) return [];
      return [{ tag: element.tagName, className: element.getAttribute('class'), left, right, scrollWidth: element.scrollWidth }];
    }).slice(0, 30);
    return { viewport, pageWidth, overflowing };
  });
  expect(layout.pageWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewport);
}

test.beforeEach(async ({ context, request }) => {
  await context.route('**/*', route => /^http:\/\/127\.0\.0\.1:(5298|5299)\//u.test(route.request().url()) ? route.continue() : route.abort());
  expect((await request.post(host + '/__test/reset')).ok()).toBeTruthy();
});

async function selectType(page, type) {
  const filters = page.getByRole('button', { name: /^Filters/u });
  if (await filters.isVisible() && !await fitFilter(page).isVisible()) await filters.click();
  await fitFilter(page).selectOption(type);
}

test('the all-categories type picker groups apparel and accessories', async ({ page, request }) => {
  expect((await request.post(host + '/__test/showcase?withRegular=true&withCropTop=true&withPouch=true')).ok()).toBeTruthy();
  await page.goto('/shop');
  await selectType(page, '');
  const type = fitFilter(page);
  await expect(type.locator('optgroup')).toHaveCount(2);
  await expect(type.locator('optgroup[label="Apparel"] option')).toHaveText(['Oversized T-shirts', 'Regular Fit T-shirts', 'Crop Tops']);
  await expect(type.locator('optgroup[label="Accessories"] option')).toHaveText(['Badges']);
  await expect(type.getByRole('option', { name: /Tote Bags|Pouches/u })).toHaveCount(0);
  await type.selectOption('regular-tee');
  await expect(page).toHaveURL('/shop?type=regular-tee');
  await expect(page.getByRole('heading', { name: 'Regular Fit T-shirts' })).toBeVisible();

  await page.goto('/shop?type=pouch');
  await selectType(page, 'pouch');
  await expect(type).toHaveValue('pouch');
  await expect(page.getByRole('link', { name: /Synthetic Pouch/u })).toBeVisible();
  await page.getByLabel('Category', { exact: true }).selectOption('Pouch Bags');
  await expect(type).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Synthetic Pouch/u })).toBeVisible();
});

test('Apparel lists orderable paired designs and crop tops with zero polos', async ({ page, request }) => {
  expect((await request.post(host + '/__test/apparel')).ok()).toBeTruthy();
  await page.goto('/shop?category=Apparel');
  await selectType(page, '');
  await expect(fitFilter(page).locator('option')).toHaveText(['All product types', 'Oversized T-shirts', 'Regular Fit T-shirts', 'Crop Tops', 'Polos']);
  await expect(page.getByRole('heading', { name: '36 designs' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Catalog pages' })).toContainText('Page 1 of 2');

  await selectType(page, 'oversized-tee');
  await expect(page.getByRole('heading', { name: '16 designs' })).toBeVisible();
  const oversized = page.locator('.gb-product-card').getByRole('link', { name: /Wish You Were Here/u });
  await expect(oversized).toHaveAttribute('href', '/product/koi-pair-oversized-tee');
  await oversized.click();
  await guide(page).click();
  await expect(page.getByRole('dialog', { name: 'Oversized T-shirts' })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('All measurements are in inches.');
  await expect(page.getByRole('dialog').getByText('29.5', { exact: true }).filter({ visible: true })).toBeVisible();

  await page.goto('/shop?category=Apparel&type=regular-tee');
  const regular = page.locator('.gb-product-card').getByRole('link', { name: /Wish You Were Here/u });
  await expect(regular.getByText('₹700–₹750 indicative', { exact: true })).toBeVisible();
  await expect(regular).toHaveAttribute('href', '/product/koi-pair-tee');
  await expect(regular.getByText('Coming soon', { exact: true })).toHaveCount(0);
  await regular.click();
  await expect(page.locator('.gb-config-price .gb-price')).toHaveText('₹700–₹750 indicative');
  await expect(page.getByText(/Artwork reference/u, { exact: false })).toBeVisible();
  await expect(page.getByRole('radio', { name: '3XL', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  await guide(page).click();
  await expect(page.getByRole('dialog', { name: 'Regular Fit T-shirts / Polos' })).toBeVisible();
  await expect(page.getByRole('dialog').getByText('15.5', { exact: true }).filter({ visible: true })).toBeVisible();
  const regularGuide = page.getByRole('dialog', { name: 'Regular Fit T-shirts / Polos' });
  await expect(regularGuide).toContainText('All measurements are in inches.');
  await expect(regularGuide.getByRole('rowheader')).toHaveText(['Chest', 'Length', 'Sleeve length', 'Shoulder']);
  await expect(regularGuide.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Chest', exact: true }) })
    .getByRole('cell')).toHaveText(['34', '36', '38', '40', '42', '44', '46']);

  await page.goto('/shop?category=Apparel&type=crop-top');
  await expect(page.getByRole('heading', { name: '3 designs' })).toBeVisible();
  await expect(page.locator('.gb-product-card').getByText('₹650–₹700 indicative', { exact: true })).toHaveCount(3);
  await expect(page.locator('.gb-product-card').getByText('Coming soon', { exact: true })).toHaveCount(0);
  await page.locator('.gb-product-card').getByRole('link', { name: /Breaking Bad Logo/u }).click();
  await expect(page.locator('.gb-config-price .gb-price')).toHaveText('₹650–₹700 indicative');
  await expect(page.locator('.gb-gallery-main img')).toBeVisible();
  await expect(page.getByRole('radio', { name: '2XL', exact: true })).toBeVisible();
  await page.getByRole('radio', { name: 'M', exact: true }).check();
  await expect(page.getByRole('button', { name: 'Add to cart' })).toBeEnabled();
  await guide(page).click();
  const crop = page.getByRole('dialog', { name: 'Crop Tops' });
  await expect(crop).toBeVisible();
  await expect(crop).toContainText('All measurements are in inches.');
  await expect(crop.getByText('21', { exact: true }).filter({ visible: true })).toBeVisible();

  await page.goto('/shop?category=Apparel&type=polo-tee&page=2');
  await expect(page.getByText('Not available yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '0 designs' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Catalog pages' })).toHaveCount(0);
  await expect(page).toHaveURL(/type=polo-tee$/u);
  const list = await request.get(host + '/api/products?category=Apparel&type=polo-tee&showcase=true&placement=designs');
  expect((await list.json()).pagination).toMatchObject({ totalProducts: 0, totalPages: 0 });
});

test('catalogue combinations keep fit, variant, quantity and price in the guest cart and staff request', async ({ page, request }) => {
  expect((await request.post(host + '/__test/apparel')).ok()).toBeTruthy();
  for (const [slug, quantity, price] of [
    ['koi-pair-oversized-tee', '2', '₹850–₹1,000'],
    ['koi-pair-tee', '3', '₹700–₹750'],
    ['breaking-bad-crop-top', '4', '₹650–₹700'],
  ]) {
    await page.goto('/product/' + slug);
    await expect(page.getByLabel('Fit', { exact: true })).toHaveCount(0);
    await expect(page.locator('.gb-config-price')).toContainText(price);
    await page.getByRole('radio', { name: 'M', exact: true }).check();
    if (slug === 'koi-pair-oversized-tee') {
      await page.getByRole('combobox', { name: 'Colour' }).selectOption('Black');
    }
    await page.getByRole('spinbutton', { name: 'Quantity' }).fill(quantity);
    await page.getByRole('button', { name: 'Add to cart' }).click();
    await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
  }
  await page.goto('/cart');
  await page.reload();
  const lines = page.locator('.gb-cart-item');
  await expect(lines).toHaveCount(3);
  await expect(lines.filter({ hasText: 'Oversized Fit · M · Black · 220 GSM' })).toContainText('Quantity: 2');
  await expect(lines.filter({ hasText: 'Regular Fit · M · Black' })).toContainText('Quantity: 3');
  await page.getByRole('link', { name: 'Continue to request' }).click();
  await page.getByLabel('Your name', { exact: true }).fill('Synthetic fit shopper');
  await page.getByLabel('Phone with country code').fill('+919876543210');
  await page.getByRole('button', { name: 'Submit order request' }).click();
  await expect(page.getByRole('heading', { name: 'Request saved' })).toBeVisible();
  const headers = { Authorization: 'Bearer admin' };
  const listing = await request.get(host + '/api/orders', { headers });
  const [order] = (await listing.json()).orders;
  const detail = await request.get(host + '/api/orders/' + order._id, { headers });
  expect((await detail.json()).order.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ productType: 'oversized-tee', variantId: '220-black-m', quantity: 2, price: 850, priceMax: 1000, totalPrice: 1700, totalPriceMax: 2000, options: expect.objectContaining({ fit: 'Oversized Fit', size: 'M', color: 'Black', gsm: '220' }) }),
    expect.objectContaining({ productType: 'regular-tee', variantId: 'black-m', quantity: 3, price: 700, priceMax: 750, totalPrice: 2100, totalPriceMax: 2250, options: expect.objectContaining({ fit: 'Regular Fit', size: 'M', color: 'Black' }) }),
    expect.objectContaining({ productType: 'crop-top', variantId: 'white-m', quantity: 4, price: 650, priceMax: 700, totalPrice: 2600, totalPriceMax: 2800, options: expect.objectContaining({ size: 'M', color: 'White' }) }),
  ]));
});

test('size guide fits across viewports and preserves Customise selections', async ({ page, request }) => {
  expect((await request.post(host + '/__test/showcase?withRegular=true')).ok()).toBeTruthy();
  await page.goto('/customise');
  await fitFilter(page).selectOption('regular-tee');
  await page.getByRole('button', { name: 'Synthetic Riff Regular Fit T-shirt' }).click();
  const selected = page.getByRole('radio', { name: '3XL', exact: true });
  await selected.check();
  const brief = page.getByLabel('Describe your idea or requested changes');
  await brief.fill('Keep this brief when opening the guide.');

  for (const [width, height, textSize] of [
    [320, 640], [360, 740], [375, 667], [390, 844], [412, 915], [768, 1024], [1024, 768], [1440, 900],
    [667, 375], [844, 390], [956, 440], [320, 640, '200%'], [844, 390, '200%'], [1024, 768, '200%'],
  ]) {
    await test.step(`${width} × ${height}${textSize ? ' at ' + textSize : ''}`, async () => {
      await page.setViewportSize({ width, height });
      await page.evaluate(value => { document.documentElement.style.fontSize = value || ''; }, textSize);
      await guide(page).scrollIntoViewIfNeeded();
      const row = await page.locator('.gb-size-row').boundingBox();
      const button = await guide(page).boundingBox();
      const sizes = await page.getByRole('group', { name: 'Size', exact: true }).boundingBox();
      expect(Math.abs(row.x + row.width - button.x - button.width)).toBeLessThan(1);
      expect(button.y + button.height).toBeLessThanOrEqual(sizes.y);
      await guide(page).focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Regular Fit T-shirts / Polos' });
      const close = dialog.getByRole('button', { name: 'Close size guide' });
      const body = dialog.getByRole('region', { name: 'Size measurements' });
      await expect(close).toBeFocused();
      const box = await dialog.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      expect(box.y).toBeGreaterThanOrEqual(0);
      const sheet = width < 640 || height <= 512 && (width <= 928 || await page.evaluate(() => matchMedia('(pointer: coarse)').matches));
      if (sheet) expect(box.y + box.height).toBeCloseTo(height, 0);
      else expect(box.y + box.height / 2).toBeCloseTo(height / 2, 0);
      await expectNoPageOverflow(page);
      expect(await body.evaluate(element => element.scrollWidth <= element.clientWidth)).toBeTruthy();
      const table = dialog.getByRole('table');
      const tableRegion = dialog.getByRole('region', { name: 'Measurements by size' });
      await expect(table).toBeVisible();
      await expect(table.getByRole('columnheader')).toHaveText(['Measure', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL']);
      const canScroll = await tableRegion.evaluate(element => element.scrollWidth > element.clientWidth);
      expect(canScroll).toBe(Boolean(textSize && width === 320));
      if (canScroll) {
        await expect(dialog.getByText('Scroll across to see more sizes.')).toBeVisible();
        await tableRegion.evaluate(element => { element.scrollLeft = element.scrollWidth; });
        const region = await tableRegion.boundingBox();
        const lastSize = await table.getByRole('columnheader', { name: '3XL' }).boundingBox();
        const measurement = await table.getByRole('columnheader', { name: 'Measure' }).boundingBox();
        expect(lastSize.x + lastSize.width).toBeLessThanOrEqual(region.x + region.width + 1);
        expect(measurement.x).toBeCloseTo(region.x, 0);
      }
      await body.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await expect(close).toBeInViewport({ ratio: 1 });
      if (width === 1440) await page.keyboard.press('Escape');
      else await close.click();
      await expect(dialog).toBeHidden();
      await expect(guide(page)).toBeFocused();
      await expect(selected).toBeChecked();
      await expect(brief).toHaveValue('Keep this brief when opening the guide.');
      await expectNoPageOverflow(page);
    });
  }
});
