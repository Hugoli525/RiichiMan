import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('uses the first supported browser preference and remembers an explicit choice on the next visit', () => {
  const saved = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  });
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh', 'zh-Hans-TW', 'ja-JP', 'zh-HK', 'en-US']);
  const visit = render(<App />);
  expect(screen.getByRole('heading', { name: '點數計算器' })).toBeVisible();
  expect(document.documentElement).toHaveAttribute('lang', 'zh-Hant');

  fireEvent.click(screen.getByRole('button', { name: '語言' }));
  expect(screen.getByRole('button', { name: '繁體中文' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(screen.getByRole('heading', { name: 'Score calculator' })).toBeVisible();
  visit.unmount();

  render(<App />);
  expect(screen.getByRole('heading', { name: 'Score calculator' })).toBeVisible();
  expect(document.documentElement).toHaveAttribute('lang', 'en');
});

it('falls back to English and switches a confirmed hand in place', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-Hans', 'zh', 'ja-JP']);
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm Hand' }));
  expect(screen.getByRole('heading', { name: 'Hand needs attention' })).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));

  expect(screen.getByRole('heading', { name: '請檢查手牌' })).toBeVisible();
  expect(screen.getByRole('button', { name: '從暗手移除一萬' })).toBeVisible();
  expect(screen.getByText('有 0 組副露時需要 14 張暗手牌，目前有 1 張。')).toBeVisible();
  expect(screen.getByRole('link', { name: 'RiichiMan' })).toBeVisible();
  expect(window.location.pathname).toBe('/');
});

it('offers a keyboard-accessible switcher in the compact header and preserves the practice result', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB', 'zh-TW']);
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  window.history.replaceState(null, '', '/practice/chinitsu');
  const user = userEvent.setup();
  render(<App />);
  expect(screen.getByRole('button', { name: 'Menu' })).toBeVisible();
  await user.click(screen.getAllByRole('button', { name: /^Discard / })[0]!);
  expect(screen.getByRole('table', { name: 'Discard results' })).toBeVisible();

  const globe = screen.getByRole('button', { name: 'Language' });
  await user.click(globe);
  await user.tab();
  expect(screen.getByRole('button', { name: 'English' })).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(globe).toHaveFocus();
  expect(globe).toHaveAttribute('aria-expanded', 'false');
  await user.keyboard('{Enter}{ArrowDown}');
  expect(screen.getByRole('button', { name: 'English' })).toHaveFocus();
  await user.keyboard('{End}');
  expect(screen.getByRole('button', { name: '繁體中文' })).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(screen.getByRole('button', { name: 'English' })).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('button', { name: '繁體中文' })).toHaveFocus();
  await user.keyboard('{Enter}');

  expect(screen.getByRole('button', { name: '語言' })).toHaveFocus();
  expect(screen.getByRole('table', { name: '打牌結果' })).toBeVisible();
});

it('opens Yaku from the compact menu and localizes the reference in place', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-US']);
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
  const sidebar = screen.getByRole('navigation', { name: 'Main navigation' });
  const link = within(sidebar).getByRole('link', { name: 'Yaku' });
  expect(sidebar.children[3]).toBe(link);
  fireEvent.click(link);
  expect(window.location.pathname).toBe('/yaku');
  expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));
  expect(screen.getByRole('heading', { name: '役種', level: 1 })).toBeVisible();
  const sixHan = within(screen.getByRole('region', { name: '6 番' }));
  expect(sixHan.getByRole('heading', { name: '清一色' })).toBeVisible();
  expect(sixHan.getByText('副露時為 5 番')).toBeVisible();
  expect(sixHan.getByText('整副手牌只由同一種數牌花色組成。')).toBeVisible();
  expect(sixHan.getByRole('img', { name: '一筒' })).toBeVisible();
});
