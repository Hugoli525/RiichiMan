import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

it('opens the second navigation item on hover or keyboard activation', async () => {
  const user = userEvent.setup();
  render(<App />);

  const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
  const practice = navigation.getByRole('button', { name: 'Practice' });
  expect(practice).toHaveAttribute('aria-expanded', 'false');
  await user.hover(practice);
  const link = navigation.getByRole('link', { name: 'Chinitsu Practice' });
  await user.hover(link);
  expect(link).toBeVisible();
  // Prevent jsdom's native navigation while checking that the source menu stays open.
  window.addEventListener('click', (event) => event.preventDefault(), { once: true });
  fireEvent.click(link, { ctrlKey: true });
  expect(practice).toHaveAttribute('aria-expanded', 'true');
  await user.unhover(link);
  expect(practice).toHaveAttribute('aria-expanded', 'false');

  await user.tab();
  await user.tab();
  expect(navigation.getByRole('link', { name: 'Score Calculator' })).toHaveFocus();
  await user.tab();
  expect(practice).toHaveFocus();
  await user.keyboard('{Enter}{Tab}');
  expect(link).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(practice).toHaveFocus();
  expect(practice).toHaveAttribute('aria-expanded', 'false');

  await user.keyboard('{Enter}{ArrowDown}');
  expect(link).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(window.location.pathname).toBe('/practice/chinitsu');
  expect(screen.getByRole('heading', { name: 'Chinitsu Practice' })).toBeVisible();

  const currentPractice = navigation.getByRole('button', { name: 'Practice' });
  currentPractice.focus();
  await user.keyboard('{Enter}{Tab}{Enter}');
  expect(currentPractice).toHaveFocus();
  expect(currentPractice).toHaveAttribute('aria-expanded', 'false');
});

it('toggles navigation on narrow screens and closes it on Escape or selection', async () => {
  vi.stubGlobal('matchMedia', (media: string) => ({
    matches: true,
    media,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  const user = userEvent.setup();
  render(<App />);

  const menu = () => screen.getByRole('button', { name: 'Menu' });
  const navigation = () => screen.queryByRole('navigation', { name: 'Main navigation' });
  expect(menu()).toHaveAttribute('aria-expanded', 'false');
  expect(navigation()).not.toBeInTheDocument();

  await user.click(menu());
  expect(menu()).toHaveAttribute('aria-expanded', 'true');
  expect(within(navigation()!).getByRole('link', { name: 'Score Calculator' }))
    .toHaveAttribute('aria-current', 'page');
  await user.click(menu());
  expect(navigation()).not.toBeInTheDocument();

  await user.click(menu());
  fireEvent.click(screen.getByRole('banner'));
  expect(navigation()).not.toBeInTheDocument();
  expect(menu()).toHaveFocus();

  await user.keyboard('{Enter}{Escape}');
  expect(navigation()).not.toBeInTheDocument();
  expect(menu()).toHaveFocus();

  await user.keyboard('{Enter}');
  expect(within(navigation()!).queryByRole('link', { name: 'Chinitsu Practice' })).not.toBeInTheDocument();
  const practice = () => within(navigation()!).getByRole('button', { name: 'Practice' });
  await user.tab();
  await user.tab();
  expect(practice()).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(window.location.pathname).toBe('/');
  expect(within(navigation()!).getByRole('button', { name: '< Back' })).toHaveFocus();
  expect(within(navigation()!).queryByRole('link', { name: 'Score Calculator' })).not.toBeInTheDocument();
  await user.tab();
  expect(within(navigation()!).getByRole('link', { name: 'Chinitsu Practice' })).toHaveFocus();
  await user.tab({ shift: true });
  await user.keyboard('{Enter}');
  expect(practice()).toHaveFocus();
  expect(within(navigation()!).queryByRole('button', { name: '< Back' })).not.toBeInTheDocument();

  await user.keyboard('{Enter}{Escape}');
  expect(navigation()).not.toBeInTheDocument();
  expect(menu()).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(practice()).toBeVisible();
  await user.click(practice());
  await user.click(within(navigation()!).getByRole('link', { name: 'Chinitsu Practice' }));
  expect(screen.getByRole('heading', { name: 'Chinitsu Practice' })).toBeVisible();
  expect(navigation()).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveFocus();
});

it('keeps focus in navigation across the breakpoint and recognizes a route with a trailing slash', async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  window.history.replaceState(null, '', '/practice/chinitsu/');
  const user = userEvent.setup();
  render(<App />);

  const practice = () => screen.getByRole('button', { name: 'Practice' });
  practice().focus();
  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  });

  const menu = screen.getByRole('button', { name: 'Menu' });
  expect(menu).toHaveFocus();
  await user.keyboard('{Enter}');
  await user.click(practice());
  const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
  expect(navigation.getByRole('link', { name: 'Chinitsu Practice' })).toHaveAttribute('aria-current', 'page');

  act(() => {
    media.matches = false;
    media.dispatchEvent(new Event('change'));
  });
  expect(practice()).toHaveFocus();
});

it('lets the player skip, reveals all nine ranks after a discard, and preserves the answer across suits', async () => {
  const user = userEvent.setup();
  window.history.replaceState(null, '', '/practice/chinitsu');
  render(<App />);

  const hand = within(screen.getByRole('region', { name: 'Your hand' }));
  const tiles = () => hand.getAllByRole('button', { name: /^Discard / });
  const ranks = () => tiles().map((tile) => tile.getAttribute('aria-label')!.split(' ')[1]);
  const next = hand.getByRole('button', { name: 'Next Hand' });
  const startingRanks = ranks();
  expect(startingRanks).toHaveLength(14);
  expect(hand.getByRole('radio', { name: 'Manzu' })).toBeChecked();
  await user.click(hand.getByRole('radio', { name: 'Souzu' }));
  expect(ranks()).toEqual(startingRanks);
  await user.click(next);
  const currentRanks = ranks();
  expect(currentRanks).not.toEqual(startingRanks);
  expect(hand.getByRole('radio', { name: 'Souzu' })).toBeChecked();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();

  await user.click(tiles()[0]!);
  const results = within(screen.getByRole('table', { name: 'Discard results' }));
  expect(results.getAllByRole('rowheader')).toHaveLength(9);
  const selectedRow = results.getByText('Your discard').closest('tr')!;
  expect(within(selectedRow).getByRole('img', { name: `${currentRanks[0]} Sou` })).toBeVisible();
  expect(selectedRow).toHaveAttribute('data-result', within(selectedRow).queryByText('Best') ? 'best' : 'incorrect');
  const bestCount = results.getAllByText('Best').length;
  await user.click(hand.getByRole('radio', { name: 'Pinzu' }));
  expect(ranks()).toEqual(currentRanks);
  expect(results.getByText('Your discard')).toBeVisible();
  expect(results.getAllByText('Best')).toHaveLength(bestCount);
  expect(results.getByRole('rowheader', { name: /^1 Pin\b/ })).toBeVisible();
  await user.click(next);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(ranks()).not.toEqual(currentRanks);
  expect(hand.getByRole('radio', { name: 'Pinzu' })).toBeChecked();
});
