import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import App from '../src/App';
import type { AccountAuth } from '../src/features/accounts/account-client';

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

type SessionStatus = 'guest' | 'signedIn';
type ChangeSession = (status: SessionStatus) => void;
const returningPlayer = { username: 'east_wind', nickname: 'East Wind' };
function renderTool(initialStatus: SessionStatus = 'guest') {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', async () => Response.json(returningPlayer));
  let changeSession: ChangeSession = () => {};
  function TestApp() {
    const [status, setStatus] = useState(initialStatus);
    changeSession = setStatus;
    const auth: AccountAuth = {
      status,
      subject: status === 'signedIn' ? 'clerk_returning_player' : undefined,
      getToken: async () => 'session-token',
      beginSignup: vi.fn(),
      verifyEmailCode: vi.fn(),
      resendEmailCode: vi.fn(),
      finishSignup: vi.fn(),
      async signInWithPassword(identifier: string, password: string) {
        const knownIdentifier = identifier.toLowerCase() === returningPlayer.username || identifier === 'player@example.com';
        if (!knownIdentifier || password !== 'returning-player-password') {
          throw new Error('invalidCredentials');
        }
        setStatus('signedIn');
      },
      async signOut() {
        setStatus('guest');
      },
    };
    return <App accountAuth={auth} />;
  }
  render(<TestApp />);
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  return {
    user: userEvent.setup(),
    account: screen.getByRole('button', { name: 'Account' }),
    changeSession,
  };
}

it('lets a player correct their credentials inline and sign in again', async () => {
  const { user, account } = renderTool();
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  const identifier = dialog.getByLabelText('Username or email');
  const password = dialog.getByLabelText('Password');

  await user.type(identifier, 'East_Wind');
  await user.type(password, 'wrong-password');
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));

  expect(await dialog.findByRole('alert')).toHaveTextContent('Check your Username or email and password, then try again.');
  expect(identifier).toHaveValue('East_Wind');
  await user.clear(password);
  await user.type(password, 'returning-player-password');
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('East Wind')).toBeVisible();
});

it('focuses Cancel first, keeps the session on cancel, and preserves the hand when signing out', async () => {
  const { user, account } = renderTool('signedIn');
  await user.click(account);
  expect(await screen.findByText('East Wind')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  const confirmation = within(screen.getByRole('dialog', { name: 'Sign out?' }));
  expect(confirmation.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Sign out' })).toHaveFocus();
  expect(screen.getByText('East Wind')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Sign out?' })).getByRole('button', { name: 'Sign out' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveFocus();

  expect(screen.getByRole('button', { name: 'Sign in' })).toBeVisible();
  expect(screen.getByText('You’re signed out.')).toBeVisible();
  expect(screen.queryByText('East Wind')).toBeNull();
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Dismiss account status' }));
  expect(screen.queryByText('You’re signed out.')).toBeNull();
  expect(screen.getByRole('main')).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});

it('localizes Cancel in the Traditional Chinese sign-out dialog', async () => {
  const { user } = renderTool('signedIn');
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  await user.click(screen.getByRole('button', { name: '帳號' }));
  await user.click(screen.getByRole('button', { name: '登出' }));

  const confirmation = within(screen.getByRole('dialog', { name: '要登出嗎？' }));
  expect(confirmation.getByRole('button', { name: '取消' })).toHaveFocus();
});

it('confirms sign-in even while the Account profile is loading', async () => {
  const { user, account } = renderTool();
  let resolveProfile!: (response: Response) => void;
  const profileRequest = new Promise<Response>((resolve) => { resolveProfile = resolve; });
  vi.stubGlobal('fetch', () => profileRequest);
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  await user.type(dialog.getByLabelText('Username or email'), returningPlayer.username);
  await user.type(dialog.getByLabelText('Password'), 'returning-player-password');
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));

  expect(screen.getByText('Loading Account…')).toBeVisible();
  expect(screen.getByText('You’re signed in.')).toBeVisible();
  await user.keyboard('{Escape}');
  expect(screen.getByText('You’re signed in.')).toBeVisible();
  resolveProfile(Response.json(returningPlayer));
});

it('keeps the hand usable as a Guest after expiry and shows the current profile when the player signs in again', async () => {
  const { user, account, changeSession } = renderTool('signedIn');
  await user.click(account);
  expect(await screen.findByText('East Wind')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(screen.getByRole('dialog', { name: 'Sign out?' })).toBeVisible();

  act(() => changeSession('guest'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveFocus();
  expect(screen.getByText('Your session ended. You can keep using the calculator.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Add 2 Man to the hand area. Drag to place.' }));
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Remove 2 Man from concealed hand' })).toBeVisible();

  vi.stubGlobal('fetch', async () => Response.json({ ...returningPlayer, nickname: 'New East Wind' }));
  await user.click(account);
  expect(screen.getByText('Your session ended. Sign in again when you’re ready.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  expect(dialog.getByText('Your session ended. Sign in again to open your account.')).toBeVisible();
  await user.type(dialog.getByLabelText('Username or email'), 'East_Wind');
  await user.type(dialog.getByLabelText('Password'), 'returning-player-password');
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByText('New East Wind')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Remove 2 Man from concealed hand' })).toBeVisible();
});

it.each(['East_Wind', 'player@example.com'])('opens the existing Account without losing the hand after signing in as %s', async (identifier) => {
  const { user, account } = renderTool();
  await user.click(account);
  await user.tab();
  await user.keyboard('{Enter}');
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  const field = dialog.getByRole('textbox', { name: 'Username or email' });
  expect(field).toHaveFocus();
  await user.type(field, identifier);
  await user.type(dialog.getByLabelText('Password'), 'returning-player-password');
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));

  const panel = within(await screen.findByRole('region', { name: 'Account' }));
  expect(await panel.findByText('East Wind')).toBeVisible();
  expect(panel.getByText('east_wind')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveFocus();
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});

it('restores Account focus on expiry and retains the expiry prompt when switching tools', async () => {
  const { user, account, changeSession } = renderTool('signedIn');
  await user.click(account);
  const settings = await screen.findByRole('button', { name: 'Account settings' });
  await user.tab();
  expect(settings).toHaveFocus();

  act(() => changeSession('guest'));
  expect(account).toHaveFocus();
  expect(screen.queryByRole('region', { name: 'Account' })).toBeNull();

  const navigation = within(screen.getByRole('navigation', { name: 'Main navigation' }));
  await user.click(navigation.getByRole('link', { name: 'Yaku' }));
  await user.click(account);
  expect(screen.getByText('Your session ended. Sign in again when you’re ready.')).toBeVisible();
});
