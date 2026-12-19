import { expect, test } from '@playwright/test';

const api = 'http://127.0.0.1:5299';
const gallery = '.gb-gallery-main';
const image = gallery + ' img';
const portrait = '/images/catalog/tshirts/koi-pair.jpg';

async function photoLayout(page) {
  return page.evaluate(() => Object.fromEntries(Object.entries({
    gallery: '.gb-gallery-main',
    details: '.gb-config-details',
    size: '.gb-size-row',
    add: '.gb-selection-actions > button',
  }).flatMap(([key, selector]) => {
    const node = document.querySelector(selector);
    if (!node) return [];
    const { x, y, width, height } = node.getBoundingClientRect();
    return [[key, { x, y, width, height }]];
  })));
}

async function verifyDelayedPhoto(page, src, selectPhoto, { fail = false, ratio } = {}) {
  const thumbnail = src.replace('/images/catalog/', '');
  const paths = url => url.pathname === src ||
    (url.pathname.startsWith('/images/catalog-thumbnails/') && url.pathname.endsWith('/' + thumbnail + '.webp'));
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  const holdPhoto = async route => {
    await waiting;
    return fail ? route.abort('failed') : route.continue();
  };
  await page.route(paths, holdPhoto);
  try {
    await selectPhoto();
    await expect(page.locator(image + '[data-pending]')).toBeAttached();
    const before = await photoLayout(page);
    expect(before.gallery.height).toBeGreaterThan(2);
    if (ratio) expect(before.gallery.width / before.gallery.height).toBeCloseTo(ratio, 1);
    release();
    if (fail) await expect(page.locator(gallery).getByText('Photo unavailable')).toBeVisible();
    else await expect(page.locator(image + ':not([data-pending])')).toBeVisible();
    expect(await photoLayout(page)).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  } finally {
    release();
    await page.unrouteAll({ behavior: 'wait' });
  }
}

test.beforeEach(async ({ context, request }) => {
  await context.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5298/') ? route.continue() : route.abort());
  expect((await request.post(api + '/__test/reset')).ok()).toBeTruthy();
});

test('a delayed or failed apparel photo keeps the gallery and order controls in place', async ({ page, request }) => {
  test.setTimeout(90000);
  expect((await request.post(api + '/__test/apparel')).ok()).toBeTruthy();
  const viewports = [
    [320, 640], [360, 740], [375, 667], [390, 844], [412, 915], [768, 1024], [1024, 768], [1440, 900],
    [667, 375], [320, 640, '200%'], [844, 390, '200%'],
  ];
  for (const [width, height, enlarged] of viewports) {
    await test.step(`${width} × ${height}${enlarged ? ' at ' + enlarged : ''}`, async () => {
      await page.setViewportSize({ width, height });
      for (const fail of [false, true]) {
        await verifyDelayedPhoto(page, portrait, async () => {
          await page.goto('/product/koi-pair-tee', { waitUntil: 'domcontentloaded' });
          await page.evaluate(size => { document.documentElement.style.fontSize = size || ''; }, enlarged);
        }, { fail, ratio: 1206 / 1543 });
      }
      await page.getByRole('radio', { name: 'M', exact: true }).check();
      await page.getByRole('button', { name: 'Size guide' }).click();
      await page.getByRole('button', { name: 'Close size guide' }).click();
      await page.getByRole('button', { name: 'Increase quantity' }).click();
      await page.getByRole('button', { name: 'Add to cart' }).click({ trial: true });
    });
  }
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to cart', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page.locator('.gb-cart-item')).toContainText('Regular Fit · M · Black');
  await expect(page.locator('.gb-cart-item')).toContainText('Quantity: 2');
});

test('the cropped poster and a switched gallery image keep their reserved proportions', async ({ page, request }) => {
  for (const fixture of ['apparel', 'poster-formats']) expect((await request.post(api + '/__test/' + fixture)).ok()).toBeTruthy();
  await page.setViewportSize({ width: 390, height: 844 });
  const coffee = '/images/catalog/posters/coffee-illustration.jpg';
  for (const fail of [false, true]) {
    await verifyDelayedPhoto(page, coffee, () => page.goto('/product/coffee-illustration-poster-a4', { waitUntil: 'domcontentloaded' }),
      { fail, ratio: 1244 / 903 });
    if (!fail) {
      expect(await page.locator(image).evaluate(img => img.getBoundingClientRect().top)).toBeLessThan((await page.locator(gallery).boundingBox()).y);
    }
  }
  await verifyDelayedPhoto(page, '/images/catalog/tshirts/attack-on-titan-levi-back.jpg', async () => {
    await page.goto('/product/attack-on-titan-levi-tee', { waitUntil: 'domcontentloaded' });
    await expect(page.locator(image + ':not([data-pending])')).toBeVisible();
    const back = page.getByRole('button', { name: 'Show image 2' });
    await back.click();
    await expect(back).toHaveAttribute('aria-pressed', 'true');
  }, { ratio: 1206 / 1199 });
});

test('a legacy photo without catalogue dimensions stays within a stable fallback frame', async ({ page, request }) => {
  const reset = await request.post(api + '/__test/reset');
  const { productId } = await reset.json();
  await page.setViewportSize({ width: 390, height: 844 });
  await verifyDelayedPhoto(page, '/images/logo.jpg',
    () => page.goto('/product/' + productId, { waitUntil: 'domcontentloaded' }), { ratio: 1 });
  await expect(page.locator(image)).toHaveCSS('object-fit', 'scale-down');
});
