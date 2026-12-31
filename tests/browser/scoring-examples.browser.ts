import { expect, test } from '@playwright/test';
import { expectReadableLabels } from './scoring-labels';

for (const labels of [
  {
    language: 'English', heading: 'example: 2 han, 30 fu', captions: ['Dealer wins', 'Non-dealer wins'],
    corner: 'Fu / Han', fu: '30 fu', ron: 'Ron', tsumo: 'Tsumo', toggle: 'Kiriage Mangan',
  },
  {
    language: '繁體中文', heading: '例子：2 番，30 符', captions: ['莊家和牌', '閒家和牌'],
    corner: '符數 / 番數', fu: '30 符', ron: '榮和', tsumo: '自摸', toggle: '切上滿貫',
  },
]) {
  test(`keeps the ${labels.language} examples readable beside or below the description`, async ({ page }) => {
    await page.goto('/scoring-tables');
    if (labels.language === '繁體中文') {
      await page.getByRole('button', { name: 'Language', exact: true }).click();
      await page.getByRole('button', { name: labels.language }).click();
    }
    const heading = page.getByRole('heading', { name: labels.heading });
    await expect(heading).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    for (const width of [1440, 1180, 941, 940, 551, 550, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      if (width === 1440) await expect(page.locator('h1')).toHaveCSS('font-size', '56px');
      const description = (await page.locator('h1 + p').boundingBox())!;
      const instruction = (await heading.boundingBox())!;
      if (width > 940) {
        expect(instruction.x).toBeGreaterThan(description.x + description.width);
      } else {
        expect(instruction.y).toBeGreaterThan(description.y + description.height);
      }

      let bottom = instruction.y + instruction.height;
      for (const caption of labels.captions) {
        const table = page.getByRole('table', { name: caption, exact: true });
        const example = page.getByRole('article').filter({ has: table });
        await expect(table.getByRole('columnheader')).toHaveText([labels.corner, '2']);
        await expect(table.getByRole('rowheader')).toHaveText(labels.fu);
        const excerpt = (await table.boundingBox())!;
        expect(excerpt.y).toBeGreaterThan(bottom);
        await expectReadableLabels(table.locator('..'), { fitRegion: true });
        bottom = excerpt.y + excerpt.height;

        for (const method of [labels.ron, labels.tsumo]) {
          const label = example.getByRole('strong').filter({ hasText: method });
          const explanation = (await label.locator('..').boundingBox())!;
          if (width > 550) {
            expect(explanation.x).toBeGreaterThan(excerpt.x + excerpt.width);
          } else {
            expect(explanation.y).toBeGreaterThan(excerpt.y + excerpt.height);
          }
          bottom = Math.max(bottom, explanation.y + explanation.height);
        }
      }
      const toggle = (await page.getByRole('button', { name: labels.toggle }).boundingBox())!;
      expect(toggle.y).toBeGreaterThan(bottom);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      for (const size of [24, 32]) {
        await page.evaluate(size => document.documentElement.style.fontSize = `${size}px`, size);
        await page.evaluate(() => document.fonts.ready);
        for (const caption of labels.captions) {
          const table = page.getByRole('table', { name: caption, exact: true });
          await expectReadableLabels(table.locator('..'), { fitRegion: true });
        }
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      }
    }
  });
}
