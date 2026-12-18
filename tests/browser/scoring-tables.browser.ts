import { expect, test } from '@playwright/test';

test('keeps both Traditional Chinese Fu / Han headings on one line at the usual font size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/scoring-tables');
  const english = page.getByRole('columnheader', { name: 'Fu / Han', exact: true });
  const fontSize = await english.first().evaluate(element => getComputedStyle(element).fontSize);

  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: '繁體中文' }).click();
  const headings = page.getByRole('columnheader', { name: '符數 / 番數', exact: true });
  await expect(headings).toHaveCount(2);
  for (const heading of await headings.all()) {
    await expect(heading).toHaveCSS('font-size', fontSize);
    const layout = await heading.evaluate(element => {
      const label = document.createRange();
      label.selectNodeContents(element);
      const text = label.getBoundingClientRect();
      const cell = element.getBoundingClientRect();
      return { lines: label.getClientRects().length, fits: text.left >= cell.left && text.right <= cell.right };
    });
    expect(layout).toEqual({ lines: 1, fits: true });
  }
});
