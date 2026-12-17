import { expect, test } from '@playwright/test';

test('narrow header keeps sign-in reachable with enlarged text, fallback fonts and a full cart', async ({ page, request }) => {
  const { productId } = await (await request.post('http://127.0.0.1:5299/__test/reset')).json();
  await page.route(/fonts\.(googleapis|gstatic)\.com/u, route => route.abort());
  await page.addInitScript(productId => {
    localStorage.setItem('groovy-guest-cart', JSON.stringify([{
      productId, name: 'Browser synthetic tee', quantity: 12, price: 550, options: { size: 'M', fit: 'Regular Fit' },
    }]));
  }, productId);
  await page.goto('/');
  const header = page.locator('.gb-header');
  const brand = header.getByRole('link', { name: 'Groovy Bugz home' });
  const menu = header.getByRole('button', { name: /menu/i });
  const navigation = header.getByRole('navigation', { name: 'Main navigation' });
  const cart = header.getByRole('link', { name: 'Request cart (12)' });
  await expect(cart).toBeVisible();

  async function checkTargets(targets) {
    const boxes = await Promise.all(targets.map(target => target.boundingBox()));
    for (const [index, box] of boxes.entries()) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
      if (index) {
        const previous = boxes[index - 1];
        expect(box.y >= previous.y + previous.height || box.x >= previous.x + previous.width).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize().width);
  }

  for (const width of [320, 360, 384, 385, 390]) {
    await page.setViewportSize({ width, height: 760 });
    const inline = header.locator('.gb-sign-in');
    if (width <= 384) {
      await expect(inline).toBeHidden();
      await checkTargets([brand, cart, menu]);
    } else {
      await expect(inline).toBeVisible();
      const lines = await inline.evaluate(link => {
        const range = document.createRange();
        range.selectNodeContents(link);
        return range.getClientRects().length;
      });
      expect(lines).toBe(1);
      await checkTargets([brand, inline, cart, menu]);
    }
  }

  await page.addStyleTag({ content: 'html { font-size: 125%; }' });
  await expect(header.locator('.gb-sign-in')).toBeHidden();
  const menuSignIn = navigation.getByRole('link', { name: 'Sign in', exact: true });
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(menuSignIn).toBeFocused();
  await expect(menuSignIn).toHaveAttribute('href', '/sign-in');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(navigation).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(menuSignIn).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/sign-in$/u);
  await page.goBack();

  await page.getByRole('button', { name: 'Test identity customer' }).click();
  const account = header.getByRole('button', { name: 'Test account' });
  await expect(account).toBeVisible();
  await expect(cart).toBeVisible();
  await checkTargets([brand, account, cart, menu]);
  await menu.click();
  await expect(navigation.getByRole('link', { name: 'Account', exact: true })).toHaveAttribute('href', '/profile');
  await expect(menuSignIn).toHaveCount(0);
});

test('product preview and request controls adapt across phone, tablet and desktop', async ({ page, request }, testInfo) => {
  const api = 'http://127.0.0.1:5299';
  await request.post(`${api}/__test/reset`);
  await request.post(`${api}/__test/poster-formats`);
  await page.route('**/api/references', route => route.fulfill({ json: { enabled: false } }));
  await page.goto('/product/coffee-illustration-poster-a4');
  const preview = page.locator('.gb-gallery-main');
  const image = preview.getByRole('img');
  const heading = page.getByRole('heading', { name: 'Coffee Illustration', exact: true });
  const form = page.locator('.gb-product-form');
  const add = form.getByRole('button', { name: 'Add to cart', exact: true });
  await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  for (const [width, height] of [[320, 640], [390, 844], [540, 760], [760, 900], [768, 900], [820, 900], [1024, 640], [1280, 720], [1440, 900], [1920, 1080]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => scrollTo(0, 0));
    const [art, title] = await Promise.all([preview.boundingBox(), heading.boundingBox()]);
    expect(art.width / art.height).toBeCloseTo(1244 / 903, 1);
    if (width <= 760) expect(title.y).toBeGreaterThan(art.y + art.height);
    else expect(title.x).toBeGreaterThan(art.x + art.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect((await add.boundingBox()).height).toBeGreaterThanOrEqual(44);
  }
  await expect(page.locator('.gb-gallery')).toHaveCSS('position', 'sticky');
  await page.screenshot({ path: testInfo.outputPath('product-desktop.png') });
  await page.setViewportSize({ width: 390, height: 760 });
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  await page.getByLabel('Quantity', { exact: true }).scrollIntoViewIfNeeded();
  const actions = form.locator('.gb-selection-actions');
  await expect(actions).toHaveCSS('position', 'sticky');
  await expect(add).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('product-mobile.png') });

  const estimate = actions.locator('.gb-mobile-estimate');
  async function chooseMode(name) {
    const option = form.getByRole('radio', { name });
    await option.evaluate(input => input.scrollIntoView({ block: 'center' }));
    await option.click();
    await expect(option).toBeChecked();
  }
  await form.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(estimate.getByText('₹100', { exact: true })).toBeVisible();
  await chooseMode('Personalise this design');
  await expect(estimate.getByText('₹120', { exact: true })).toBeVisible();
  await add.click();
  await expect(form.getByRole('alert')).toContainText('Describe your idea');
  const brief = form.getByLabel('Describe your idea or requested changes');
  await expect(brief).toBeFocused();
  await expect(actions).toHaveCSS('position', 'static');
  await expect(form.getByText('Reference uploads are currently unavailable.', { exact: false })).toBeVisible();
  await expect(form.locator('input[type=file]')).toHaveCount(0);
  await brief.fill('Move the caption below the cup.');
  await chooseMode('Order as shown');
  await expect(brief).toHaveCount(0);
  await expect(estimate.getByText('₹100', { exact: true })).toBeVisible();
  await chooseMode('Personalise this design');
  await expect(brief).toHaveValue('Move the caption below the cup.');
  await page.getByRole('radio', { name: /13 × 19 in/ }).check();
  await expect(form.getByRole('radio', { name: 'Order as shown' })).toBeDisabled();
  await expect(estimate.getByText('₹150', { exact: true })).toBeVisible();
  const footer = page.locator('footer');
  await footer.scrollIntoViewIfNeeded();
  const [footerBox, actionBox] = await Promise.all([footer.boundingBox(), actions.boundingBox()]);
  expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(footerBox.y);
});

test('product type and category controls stay aligned on Shop and Apparel', async ({ page, request }) => {
  const api = 'http://127.0.0.1:5299';
  await request.post(`${api}/__test/reset`);
  await request.post(`${api}/__test/showcase`);

  for (const url of ['/shop', '/shop?category=Apparel']) {
    await page.setViewportSize({ width: 740, height: 600 });
    await page.goto(url);
    const category = page.getByRole('combobox', { name: 'Category', exact: true });
    const type = page.getByRole('combobox', { name: 'Product type', exact: true });
    const advanced = page.getByRole('button', { name: 'More filters' });
    await expect(type).toBeVisible();
    for (const width of [689, 740, 820, 1024, 1440]) {
      await page.setViewportSize({ width, height: 600 });
      const categoryBox = await category.boundingBox();
      const typeBox = await type.boundingBox();
      const advancedBox = await advanced.boundingBox();
      expect(Math.abs(typeBox.height - categoryBox.height), `${url} at ${width}px`).toBeLessThan(1);
      expect(Math.abs(typeBox.y - advancedBox.y)).toBeLessThan(1);
    }

    await page.setViewportSize({ width: 320, height: 568 });
    await page.getByRole('button', { name: /^Filters/ }).click();
    await expect(type).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await type.selectOption('oversized-tee');
    await expect(page).toHaveURL(/type=oversized-tee/u);
  }
});

test('format cards keep their images and labels inside their links at narrow and intermediate widths', async ({ page }) => {
  await page.goto('/');
  const cards = page.locator('.gb-collections a');
  await expect(cards).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready);

  for (const width of [320, 600, 747, 820, 928, 1024]) {
    await page.setViewportSize({ width, height: 604 });
    const overflowingCards = await cards.evaluateAll(links => links.filter(link => {
      const bounds = link.getBoundingClientRect();
      return [...link.querySelectorAll('.gb-collection-image, .gb-collection-label, strong, small, svg')].some(child => {
        const childBounds = child.getBoundingClientRect();
        return childBounds.left < bounds.left || childBounds.right > bounds.right || child.scrollWidth > child.clientWidth + 1;
      });
    }).map(link => link.textContent));
    expect(overflowingCards, `format cards at ${width}px`).toEqual([]);
  }
});

test('the Story team photos sit beside the desktop copy and between the copy and actions on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/our-story');
  const team = page.getByRole('region', { name: 'The people behind the table.' });
  const copy = team.locator('.gb-story-team-copy');
  const photos = team.locator('.gb-story-team-photos');
  const actions = team.locator('.gb-story-actions');
  await expect(team.getByRole('figure')).toHaveCount(2);

  const desktopCopy = await copy.boundingBox();
  const desktopPhotos = await photos.boundingBox();
  const desktopActions = await actions.boundingBox();
  expect(desktopPhotos.x).toBeGreaterThan(desktopCopy.x + desktopCopy.width);
  expect(desktopPhotos.y).toBeLessThan(desktopCopy.y);
  expect(desktopActions.y + desktopActions.height).toBeLessThan(desktopPhotos.y + desktopPhotos.height);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCopy = await copy.boundingBox();
  const mobilePhotos = await photos.boundingBox();
  const mobileActions = await actions.boundingBox();
  expect(mobilePhotos.y).toBeGreaterThan(mobileCopy.y + mobileCopy.height);
  expect(mobileActions.y).toBeGreaterThan(mobilePhotos.y + mobilePhotos.height);
});

test('the Founder’s Note follows the Story hero and the two pages show their assigned photos', async ({ page }) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/our-story');
    const note = page.getByRole('region', { name: 'Founder’s Note' });
    const hero = page.getByRole('region', { name: /Meet us at the merch table/ });
    const stalls = page.getByRole('region', { name: 'The table in real life.' });
    const photo = note.getByRole('img');
    await note.scrollIntoViewIfNeeded();
    await expect(note.locator('blockquote')).toHaveText("Groovy Bugz was made to tell a story, write a song, bring an old record to life with the idea of carrying it with us. We bring out what your mind thinks but can't somehow put it on the canvases.");
    await expect(photo).toHaveAttribute('src', '/images/contact-merch-table.webp');
    await expect.poll(() => photo.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    const [heroBounds, noteBounds, stallsBounds] = await Promise.all([hero.boundingBox(), note.boundingBox(), stalls.boundingBox()]);
    expect(noteBounds.y).toBeGreaterThanOrEqual(heroBounds.y + heroBounds.height - 1);
    expect(stallsBounds.y).toBeGreaterThanOrEqual(noteBounds.y + noteBounds.height - 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await page.goto('/contact');
    const contactPhoto = page.locator('.gb-contact-postcard').getByRole('img', { name: /Two Groovy Bugz team members/ });
    await contactPhoto.scrollIntoViewIfNeeded();
    await expect.poll(() => contactPhoto.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    expect(await contactPhoto.evaluate(img => img.currentSrc)).toMatch(/\/images\/contact-team-(360|720)\.webp$/u);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
