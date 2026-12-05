import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import App from '../src/App';

afterEach(() => window.history.replaceState(null, '', '/'));

const fuRow = (table: HTMLElement, fu: number) =>
  within(within(table).getByRole('rowheader', { name: `${fu} fu` }).closest('tr')!);

it('opens Scoring Tables at a clean URL and compares both Kiriage Mangan hands', () => {
  render(<App />);
  const link = screen.getByRole('link', { name: 'Scoring Tables' });
  fireEvent.click(link);
  expect(window.location.pathname).toBe('/scoring-tables');
  expect(link).toHaveAttribute('aria-current', 'page');

  const dealer = screen.getByRole('table', { name: 'Dealer' });
  const nonDealer = screen.getByRole('table', { name: 'Non-dealer' });
  const toggle = screen.getByRole('button', { name: 'Kiriage Mangan' });
  expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(fuRow(dealer, 30).getByRole('cell', { name: /Mangan 12,000 4,000/ })).toHaveAttribute('rowspan', '9');
  expect(fuRow(nonDealer, 60).getByRole('cell', { name: /Mangan 8,000 2,000 \/ 4,000/ })).toHaveAttribute('rowspan', '6');

  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-pressed', 'false');
  for (const fu of [30, 60]) {
    expect(fuRow(dealer, fu).getByRole('cell', { name: /11,600 3,900/ })).toBeInTheDocument();
    expect(fuRow(nonDealer, fu).getByRole('cell', { name: /7,700 2,000 \/ 3,900/ })).toBeInTheDocument();
  }
  expect(fuRow(dealer, 40).getByRole('cell', { name: /Mangan 12,000 4,000/ })).toHaveAttribute('rowspan', '8');
});

it('loads the tables directly and distinguishes unavailable payments and limit tiers', () => {
  window.history.replaceState(null, '', '/scoring-tables');
  render(<App />);

  const dealer = screen.getByRole('table', { name: 'Dealer' });
  expect(within(dealer).getByRole('columnheader', { name: '11+' })).toBeInTheDocument();
  expect(within(dealer).getByRole('columnheader', { name: 'Yakuman' })).toBeInTheDocument();
  expect(within(dealer).getByRole('cell', { name: 'Sanbaiman 36,000 12,000' })).toHaveAttribute('rowspan', '11');
  expect(within(dealer).getByRole('cell', { name: 'Yakuman 48,000 16,000' })).toHaveAttribute('rowspan', '11');
  expect(fuRow(dealer, 20).getByRole('cell', { name: '— 700' })).toBeInTheDocument();
  expect(fuRow(dealer, 25).getByRole('cell', { name: '2,400 —' })).toBeInTheDocument();
  const fu = screen.getByRole('table', { name: 'Fu calculation' });
  expect(within(fu).getByRole('rowheader', { name: 'Seven Pairs' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'Score Calculator' }));
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('heading', { name: 'Score calculator' })).toBeInTheDocument();
});
