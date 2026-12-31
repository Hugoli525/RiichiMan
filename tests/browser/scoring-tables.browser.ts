import { expect, test, type Locator, type Page } from '@playwright/test';

function paymentRegions(page: Page, names: string[]) {
  return names.map(name => page.getByRole('region', { name, exact: true }));
}

const englishRegions = (page: Page) => paymentRegions(page, ['Dealer scoring table', 'Non-dealer scoring table']);
const chineseRegions = (page: Page) => paymentRegions(page, ['莊家點數表', '閒家點數表']);

async function switchToChinese(page: Page) {
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('button', { name: '繁體中文' }).click();
}

async function expectReadableLabels(region: Locator) {
  const problems = await region.evaluate(table => {
    const problems: string[] = [];
    for (const cell of table.querySelectorAll('th, td')) {
      const bounds = cell.getBoundingClientRect();
      let previousBottom = bounds.top;
      // Each header, tier and payment line must fit, including the spaces around the slash.
      for (const line of cell.children.length ? cell.children : [cell]) {
        if (getComputedStyle(line).clip !== 'auto') continue;
        const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        const fragments: DOMRect[] = [];
        let text = '';
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (getComputedStyle(node.parentElement!).clip !== 'auto') continue;
          range.selectNodeContents(node);
          fragments.push(...range.getClientRects());
          text += node.textContent;
        }
        const top = Math.min(...fragments.map(rect => rect.top));
        const bottom = Math.max(...fragments.map(rect => rect.bottom));
        if (!fragments.length || fragments.some(rect => rect.top !== top)) {
          problems.push(`Wrapped or missing: ${text}`);
        }
        if (top < previousBottom || bottom > bounds.bottom ||
            fragments.some(rect => rect.left < bounds.left || rect.right > bounds.right)) {
          problems.push(`Clipped or overlapping: ${text}`);
        }
        previousBottom = bottom;
      }
    }
    return problems;
  });
  expect(problems).toEqual([]);
}

async function expectReachableColumns(region: Locator, yakuman: string) {
  await region.evaluate(table => table.scrollLeft = 0);
  await region.focus();
  await expect(region).toBeFocused();
  await region.press('ArrowRight');
  await expect.poll(() => region.evaluate(table => table.scrollLeft)).toBeGreaterThan(0);
  const last = region.getByRole('columnheader', { name: yakuman, exact: true });
  await last.scrollIntoViewIfNeeded();
  const ends = await region.evaluate(table => {
    const left = table.getBoundingClientRect().left + table.clientLeft;
    const right = left + table.clientWidth;
    const last = table.querySelector('thead th:last-child')!.getBoundingClientRect();
    return {
      fuVisible: Array.from(table.querySelectorAll('tr > th:first-child')).every(header => {
        const sticky = header.getBoundingClientRect();
        return sticky.left >= left && sticky.right <= last.left;
      }),
      yakumanVisible: last.right <= right,
    };
  });
  expect(ends).toEqual({ fuVisible: true, yakumanVisible: true });
}

for (const language of ['English', 'Traditional Chinese']) {
  for (const width of [1440, 1180, 390, 320]) {
    test(`fits each ${language} payment, tier and header at ${width}px in both Kiriage states`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/scoring-tables');
      const chinese = language === 'Traditional Chinese';
      if (chinese) await switchToChinese(page);
      const regions = chinese ? chineseRegions(page) : englishRegions(page);
      const toggle = page.getByRole('button', { name: chinese ? '切上滿貫' : 'Kiriage Mangan' });
      for (const enabled of ['true', 'false']) {
        await expect(toggle).toHaveAttribute('aria-pressed', enabled);
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        for (const region of regions) {
          await expect(region).toBeVisible();
          await expectReadableLabels(region);
          const overflow = await region.evaluate(table => table.scrollWidth - table.clientWidth);
          if (width >= 1180) {
            expect(overflow).toBe(0);
          } else {
            expect(overflow).toBeGreaterThan(0);
            await expectReachableColumns(region, chinese ? '役滿' : 'Yakuman');
          }
        }
        await toggle.click();
      }
    });
  }
}

test('uses tabular Segoe UI numerals for payment amounts and numeric headers', async ({ page }) => {
  await page.goto('/scoring-tables');
  const [dealer, nonDealer] = englishRegions(page);
  for (const region of [dealer, nonDealer]) {
    const headers = [
      region.getByRole('columnheader', { name: '2', exact: true }),
      region.getByRole('rowheader', { name: '30 fu', exact: true }),
    ];
    for (const header of headers) {
      await expect(header).toHaveCSS('font-family', '"Segoe UI", sans-serif');
      await expect(header).toHaveCSS('font-variant-numeric', 'tabular-nums');
      await expect(header).toHaveCSS('font-feature-settings', '"zero" 0');
    }
    const payment = region.getByRole('cell', {
      name: region === dealer
        ? 'Yakuman Ron 48,000 Tsumo each opponent pays 16,000'
        : 'Yakuman Ron 32,000 Tsumo each non-dealer pays 8,000 / dealer pays 16,000',
      exact: true,
    });
    const { amounts, separator } = await payment.evaluate(cell => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const numerals = [];
      let separator;
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.textContent === ' / ') separator = getComputedStyle(node.parentElement!).whiteSpace;
        if (!/\d/.test(node.textContent!)) continue;
        const style = getComputedStyle(node.parentElement!);
        numerals.push([style.fontFamily, style.fontVariantNumeric, style.fontFeatureSettings, style.fontSize]);
      }
      return { amounts: numerals, separator };
    });
    if (region === nonDealer) expect(separator).toBe('nowrap');
    const numeralStyle = ['"Segoe UI", sans-serif', 'tabular-nums', '"zero" 0'];
    expect(amounts[0]).toEqual([...numeralStyle, '15px']);
    for (const amount of amounts.slice(1)) {
      expect(amount).toEqual([...numeralStyle, '14px']);
    }
  }
});

test('keeps both Traditional Chinese Fu / Han headings on one line at the usual font size', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/scoring-tables');
  const english = englishRegions(page)[0].getByRole('columnheader', { name: 'Fu / Han', exact: true });
  const fontSize = await english.evaluate(element => getComputedStyle(element).fontSize);

  await switchToChinese(page);
  for (const region of chineseRegions(page)) {
    const heading = region.getByRole('columnheader', { name: '符數 / 番數', exact: true });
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
