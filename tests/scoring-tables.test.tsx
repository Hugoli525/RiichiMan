import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import App from '../src/App';

afterEach(() => window.history.replaceState(null, '', '/'));

const fuRow = (table: HTMLElement, fu: number) =>
  within(within(table).getByRole('rowheader', { name: `${fu} fu` }).closest('tr')!);
const mainNavigation = () => within(screen.getByRole('navigation', { name: 'Main navigation' }));
const englishDescription =
  'The top number shows how many points the player who discarded the winning tile pays for ron. ' +
  'The bottom number shows how much each of the other three players pays for tsumo. ' +
  'If the dealer wins by tsumo, all three pay the same amount. ' +
  'If a non-dealer wins by tsumo, the amounts are shown in “non-dealer / dealer” order. ' +
  'A dash means the payment does not apply. At 5 han or more, fu has no effect on the points.';

it('opens Scoring Tables at a clean URL and compares both Kiriage Mangan hands', () => {
  render(<App />);
  const link = mainNavigation().getByRole('link', { name: 'Scoring Tables' });
  fireEvent.click(link);
  expect(window.location.pathname).toBe('/scoring-tables');
  expect(link).toHaveAttribute('aria-current', 'page');
  expect(screen.getByText(englishDescription)).toBeVisible();

  const dealer = screen.getByRole('table', { name: 'Dealer' });
  const nonDealer = screen.getByRole('table', { name: 'Non-dealer' });
  const toggle = screen.getByRole('button', { name: 'Kiriage Mangan' });
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(fuRow(dealer, 30).getByRole('cell', {
    name: 'Mangan Ron 12,000 Tsumo each opponent pays 4,000',
  })).toHaveAttribute('rowspan', '9');
  expect(fuRow(nonDealer, 60).getByRole('cell', {
    name: 'Mangan Ron 8,000 Tsumo each non-dealer pays 2,000 / dealer pays 4,000',
  })).toHaveAttribute('rowspan', '6');

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  for (const fu of [30, 60]) {
    expect(fuRow(dealer, fu).getByRole('cell', {
      name: 'Ron 11,600 Tsumo each opponent pays 3,900',
    })).toBeInTheDocument();
    expect(fuRow(nonDealer, fu).getByRole('cell', {
      name: 'Ron 7,700 Tsumo each non-dealer pays 2,000 / dealer pays 3,900',
    })).toBeInTheDocument();
  }
  expect(fuRow(dealer, 40).getByRole('cell', {
    name: 'Mangan Ron 12,000 Tsumo each opponent pays 4,000',
  })).toHaveAttribute('rowspan', '8');

  const chineseDescription =
    '上方數字為榮和後放銃者需要支付的點數。下方數字為自摸後另外三家各自需要支付的點數，' +
    '莊家自摸時各家支付相同的點數，閒家自摸時各家支付的點數以「閒家 / 莊家」排列。' +
    '破折號表示不適用。5 番以上的點數不受符數影響。';
  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
  expect(screen.getByText(chineseDescription)).toBeVisible();
  expect(screen.queryByText(englishDescription)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '切上滿貫' })).toHaveAttribute('aria-pressed', 'false');

  fireEvent.click(screen.getByRole('button', { name: '語言' }));
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(screen.getByText(englishDescription)).toBeVisible();
  expect(screen.queryByText(chineseDescription)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Kiriage Mangan' })).toHaveAttribute('aria-pressed', 'false');
  expect(window.location.pathname).toBe('/scoring-tables');
});

it('loads the tables directly and distinguishes unavailable payments and limit tiers', () => {
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);
  expect(screen.getByText(englishDescription)).toBeVisible();

  const dealer = screen.getByRole('table', { name: 'Dealer' });
  expect(within(dealer).getByRole('columnheader', { name: '11+' })).toBeInTheDocument();
  expect(within(dealer).getByRole('columnheader', { name: 'Yakuman' })).toBeInTheDocument();
  expect(within(dealer).getByRole('cell', {
    name: 'Sanbaiman Ron 36,000 Tsumo each opponent pays 12,000',
  })).toHaveAttribute('rowspan', '11');
  expect(within(dealer).getByRole('cell', {
    name: 'Yakuman Ron 48,000 Tsumo each opponent pays 16,000',
  })).toHaveAttribute('rowspan', '11');
  expect(fuRow(dealer, 20).getByRole('cell', { name: 'Ron unavailable Tsumo each opponent pays 700' })).toBeInTheDocument();
  expect(fuRow(dealer, 25).getByRole('cell', { name: 'Ron 2,400 Tsumo unavailable' })).toBeInTheDocument();
  const fu = screen.getByRole('table', { name: 'Fu calculation' });
  expect(within(fu).getByRole('rowheader', { name: 'Seven Pairs' })).toBeInTheDocument();

  fireEvent.click(mainNavigation().getByRole('link', { name: 'Score Calculator' }));
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Score calculator' })).toBeInTheDocument();
});

it('shows the Kiriage explanation on hover and keyboard focus and dismisses it with Escape', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);

  const toggle = screen.getByRole('button', { name: 'Kiriage Mangan' });
  const description = 'Upgrades 4 han 30 fu and 3 han 60 fu to Mangan.';
  expect(toggle).toHaveAccessibleDescription(description);
  expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

  await user.hover(toggle);
  const tooltip = screen.getByRole('tooltip');
  expect(tooltip).toHaveTextContent(description);
  await user.hover(tooltip);
  expect(tooltip).toBeVisible();
  await user.keyboard('{Escape}');
  expect(tooltip).not.toBeVisible();
  await user.unhover(tooltip);

  for (let index = 0; index < 5; index++) await user.tab();
  expect(mainNavigation().getByRole('link', { name: 'Yaku' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: 'Language' })).toHaveFocus();
  await user.tab();
  expect(toggle).toHaveFocus();
  expect(tooltip).toBeVisible();
  await user.keyboard('{Escape}');
  expect(tooltip).not.toBeVisible();
  expect(toggle).toHaveFocus();
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

it('organizes the fu reference by condition type and shows the general rules above it', () => {
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);

  const fuTable = screen.getByRole('table', { name: 'Fu calculation' });
  const table = within(fuTable);
  const examples = [
    ['Winning method', 'Closed hand won by ron +10 fu'],
    ['Pair type', 'Double-wind pair +2 fu'],
    ['Wait type', 'Two-sided or shanpon wait 0 fu'],
    ['Triplet / quad type', 'Triplet completed by ron on a shanpon wait Use open triplet fu'],
    ['Special cases', 'Seven Pairs 25 fu fixed'],
  ];
  for (const [category, example] of examples) {
    const group = table.getByRole('row', { name: category }).closest('tbody')!;
    expect(within(group).getByRole('row', { name: example })).toBeInTheDocument();
  }
  const generalRules = /Start with 20 fu\. Sequences add 0 fu\. Round up to a multiple of 10/;
  expect(screen.getByText(generalRules)).toBeVisible();
  expect(fuTable).toHaveAccessibleDescription(generalRules);
});

it('explains the same 2 han, 30 fu payments in both languages across Kiriage Mangan settings', () => {
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);

  function checkExample({ winner, caption, fu, payment, ron, tsumo }: {
    winner: string;
    caption: string;
    fu: string;
    payment: string;
    ron: string;
    tsumo: string;
  }) {
    const table = screen.getByRole('table', { name: winner });
    const excerpt = screen.getByRole('table', { name: caption });
    const row = within(table).getByRole('rowheader', { name: fu }).closest('tr')!;
    const han = within(table).getByRole('columnheader', { name: '2' });
    const fullCell = within(row).getByRole('cell', { name: payment });
    expect(fullCell).toHaveAttribute('headers', expect.stringContaining(han.id));
    const exampleCell = within(excerpt).getByRole('cell', { name: payment });
    expect(exampleCell.textContent).toBe(fullCell.textContent);
    const example = within(excerpt.closest('article')!);
    expect(example.getByText(ron)).toBeVisible();
    expect(example.getByText(tsumo)).toBeVisible();
  }

  function checkEnglish() {
    expect(screen.getByRole('heading', { name: 'example: 2 han, 30 fu' })).toBeVisible();
    checkExample({
      winner: 'Dealer', caption: 'Dealer wins', fu: '30 fu',
      payment: 'Ron 2,900 Tsumo each opponent pays 1,000',
      ron: 'The discarder pays 2,900 points.',
      tsumo: 'Each opponent pays 1,000 points.',
    });
    checkExample({
      winner: 'Non-dealer', caption: 'Non-dealer wins', fu: '30 fu',
      payment: 'Ron 2,000 Tsumo each non-dealer pays 500 / dealer pays 1,000',
      ron: 'The discarder pays 2,000 points.',
      tsumo: 'The other two non-dealers pay 500 each. The dealer pays 1,000.',
    });
  }

  function checkChinese() {
    expect(screen.getByRole('heading', { name: '例子：2 番，30 符' })).toBeVisible();
    checkExample({
      winner: '莊家', caption: '莊家和牌', fu: '30 符',
      payment: '榮和 2,900 自摸 每位對手支付 1,000',
      ron: '放銃者支付 2,900 點。',
      tsumo: '另外三家各付 1,000 點。',
    });
    checkExample({
      winner: '閒家', caption: '閒家和牌', fu: '30 符',
      payment: '榮和 2,000 自摸 每位閒家支付 500 / 莊家支付 1,000',
      ron: '放銃者支付 2,000 點。',
      tsumo: '另外兩位閒家各付 500 點，莊家付 1,000 點。',
    });
  }

  checkEnglish();
  fireEvent.click(screen.getByRole('button', { name: 'Kiriage Mangan' }));
  checkEnglish();
  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
  checkChinese();
  fireEvent.click(screen.getByRole('button', { name: '切上滿貫' }));
  checkChinese();
  fireEvent.click(screen.getByRole('button', { name: '語言' }));
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
});
