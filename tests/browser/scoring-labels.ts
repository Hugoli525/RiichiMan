import { expect, type Locator } from '@playwright/test';

export async function expectReadableLabels(region: Locator, { fitRegion = false } = {}) {
  const problems = await region.evaluate((table, fitRegion) => {
    const problems: string[] = [];
    const wrapper = table.getBoundingClientRect();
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
        if (fitRegion && fragments.some(rect => rect.left < wrapper.left || rect.right > wrapper.right ||
            rect.top < wrapper.top || rect.bottom > wrapper.bottom)) {
          problems.push(`Outside wrapper: ${text}`);
        }
        previousBottom = bottom;
      }
    }
    return problems;
  }, fitRegion);
  expect(problems).toEqual([]);
}
