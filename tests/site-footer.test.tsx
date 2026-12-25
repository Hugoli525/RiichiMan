import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('shows Traditional Chinese tool links and marks the current tool for a signed-in player', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-TW']);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ nickname: '東風', username: 'eastwind' })));
  window.history.replaceState(null, '', '/practice/chinitsu/');
  render(<App accountAuth={{
    status: 'signedIn', subject: 'user_player', beginSignup: vi.fn(), verifyEmailCode: vi.fn(),
    resendEmailCode: vi.fn(), finishSignup: vi.fn(), getToken: vi.fn().mockResolvedValue('account-session'),
    signInWithPassword: vi.fn(), signOut: vi.fn(),
  }} />);

  fireEvent.click(screen.getByRole('button', { name: '帳號' }));
  expect(await screen.findByText('eastwind')).toBeVisible();
  const footer = within(screen.getByRole('contentinfo'));
  const tools = within(footer.getByRole('navigation', { name: '工具' }));
  expect(tools.getAllByRole('link').map((link) => link.textContent)).toEqual([
    '點數計算器', '清一色練習', '點數表', '役種',
  ]);
  expect(tools.getByRole('link', { current: 'page', name: '清一色練習' })).toBeVisible();
  fireEvent.click(tools.getByRole('link', { name: '點數表' }));
  expect(screen.getByRole('heading', { name: '點數表', level: 1 })).toBeVisible();
});

it('offers direct links to all four tools before site policies are published', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  render(<App policies={{}} />);

  const footer = within(screen.getByRole('contentinfo'));
  const tools = within(footer.getByRole('navigation', { name: 'Tools' }));
  const destinations = [
    ['Score Calculator', '/'],
    ['Chinitsu Practice', '/practice/chinitsu'],
    ['Scoring Tables', '/scoring-tables'],
    ['Yaku', '/yaku'],
  ];

  expect(footer.getByText('© 2026 RiichiMan')).toBeVisible();
  expect(footer.getAllByRole('navigation')).toHaveLength(1);
  expect(footer.getAllByRole('link')).toEqual(tools.getAllByRole('link'));
  expect(footer.queryByRole('button')).not.toBeInTheDocument();
  expect(tools.getAllByRole('link').map((link) => link.textContent)).toEqual(destinations.map(([label]) => label));

  for (const [label, path] of [...destinations.slice(1), destinations[0]!]) {
    const link = tools.getByRole('link', { name: label });
    expect(link).toHaveAttribute('href', path);
    fireEvent.click(link);
    expect(window.location.pathname).toBe(path);
    expect(tools.getByRole('link', { current: 'page' })).toBe(link);
  }
});
