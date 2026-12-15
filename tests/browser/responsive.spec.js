import { expect, test } from '@playwright/test';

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
