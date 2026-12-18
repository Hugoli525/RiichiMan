import { expect, test, type Locator, type Page } from '@playwright/test';

async function center(tile: Locator) {
  const bounds = await tile.boundingBox();
  if (!bounds) throw new Error('Expected the tile or drop area to be visible');
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

async function dragTo(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 3 });
}

test('lets another tile be dragged while a Tile wall tile returns', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/tests/browser/accounts.html');
  const hand = page.getByRole('region', { name: 'Concealed hand area' });
  const wallTile = (name: string) => page.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` });
  await dragTo(page, await center(wallTile('1 Man')), await center(hand));
  await page.mouse.up();
  const landingTile = page.locator('.tile-landing-preview');
  await expect(landingTile).toBeVisible();
  await dragTo(page, await center(wallTile('2 Man')), await center(hand));
  expect(await landingTile.isVisible()).toBe(true);
  await page.mouse.up();

  await expect(hand.getByRole('button', { name: 'Remove 1 Man from concealed hand', exact: true })).toBeVisible();
  await expect(hand.getByRole('button', { name: 'Remove 2 Man from concealed hand', exact: true })).toBeVisible();
});

test('lets a Meld tile move while a reordered Concealed hand tile lands', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1200 });
  await page.goto('/tests/browser/accounts.html');
  const hand = page.getByRole('region', { name: 'Concealed hand area' });
  for (const name of ['1 Man', '2 Man', '3 Man']) {
    await page.getByRole('button', { name: `Add ${name} to the hand area. Drag to place.` }).click();
  }
  await page.getByRole('button', { name: 'Add meld', exact: true }).click();
  await page.getByRole('button', { name: 'Add 4 Man to the selected meld. Drag to place.' }).click();

  const first = hand.getByRole('button', { name: /^1 Man, position 1 / });
  const last = await center(hand.getByRole('button', { name: /^3 Man, position 3 / }));
  await dragTo(page, await center(first), { x: last.x + 10, y: last.y });
  await page.mouse.up();
  const landingTile = page.locator('.tile-landing-preview');
  await expect(landingTile).toBeVisible();

  const meldTile = page.getByRole('button', { name: 'Remove 4 Man from meld', exact: true });
  await dragTo(page, await center(meldTile), await center(hand));
  expect(await landingTile.isVisible()).toBe(true);
  await page.mouse.up();

  await expect(hand.getByRole('button', { name: /^1 Man, position 3 / })).toBeVisible();
  await expect(hand.getByRole('button', { name: 'Remove 4 Man from concealed hand', exact: true })).toBeVisible();
  await expect(meldTile).toHaveCount(0);
});
