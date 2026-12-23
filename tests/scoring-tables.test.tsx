import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import App from '../src/App';

afterEach(() => window.history.replaceState(null, '', '/'));

const fuRow = (table: HTMLElement, fu: number) =>
  within(within(table).getByRole('rowheader', { name: `${fu} fu` }).closest('tr')!);
const mainNavigation = () => within(screen.getByRole('navigation', { name: 'Main navigation' }));

it('opens Scoring Tables at a clean URL and compares both Kiriage Mangan hands', () => {
  render(<App />);
  const link = mainNavigation().getByRole('link', { name: 'Scoring Tables' });
  fireEvent.click(link);
  expect(window.location.pathname).toBe('/scoring-tables');
  expect(link).toHaveAttribute('aria-current', 'page');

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
});

it('loads the tables directly and distinguishes unavailable payments and limit tiers', () => {
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);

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
