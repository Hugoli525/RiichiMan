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
  window.localStorage?.removeItem('riichiman.language');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

type SessionStatus = 'guest' | 'signedIn';
type ChangeSession = (status: SessionStatus, subject?: string) => void;
const returningPlayer = { username: 'east_wind', nickname: 'East Wind' };
function renderTool(initialStatus: SessionStatus = 'guest',
  waitForRequest?: (changeSession: ChangeSession, next: SessionStatus) => Promise<void>) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', async () => Response.json(returningPlayer));
  let changeSession: ChangeSession = () => {};
  function TestApp() {
    const [status, setStatus] = useState(initialStatus);
    const [subject, setSubject] = useState('clerk_returning_player');
    changeSession = (nextStatus, nextSubject = 'clerk_returning_player') => {
      setStatus(nextStatus);
      setSubject(nextSubject);
    };
    const auth: AccountAuth = {
      status,
      subject: status === 'signedIn' ? subject : undefined,
      getToken: async () => 'session-token',
      beginSignup: vi.fn(),
      verifyEmailCode: vi.fn(),
      resendEmailCode: vi.fn(),
      finishSignup: vi.fn(),
      async signInWithPassword(identifier, password, expectSession) {
        const knownIdentifier = identifier.toLowerCase() === returningPlayer.username || identifier === 'player@example.com';
        if (!knownIdentifier || password !== 'returning-player-password') {
          throw new Error('invalidCredentials');
        }
        expectSession('clerk_returning_player');
        if (waitForRequest) await waitForRequest(changeSession, 'signedIn');
        else changeSession('signedIn');
      },
      async signOut() {
        if (waitForRequest) await waitForRequest(changeSession, 'guest');
        else changeSession('guest');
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

async function startSignIn(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  fireEvent.change(dialog.getByLabelText('Username or email'), { target: { value: returningPlayer.username } });
  fireEvent.change(dialog.getByLabelText('Password'), { target: { value: 'returning-player-password' } });
  await user.click(dialog.getByRole('button', { name: 'Sign in' }));
}

function visit(pathname: string) {
  window.history.pushState(null, '', pathname);
  fireEvent.popState(window);
}

function deferredRequest() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  return { resolve, reject, promise };
}

it('reports sign-in on the destination without reopening Account or stealing tool focus', async () => {
  const request = deferredRequest();
  const { user, account } = renderTool('guest', async (changeSession) => {
    await request.promise;
    changeSession('signedIn');
  });
  await startSignIn(user);
  visit('/yaku');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('main')).toHaveFocus();
  await act(() => request.resolve());
  expect(screen.getByText('You’re signed in.')).toBeVisible();
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('main')).toHaveFocus();
});

it('shows progress on demand and restores Guest actions after a failed sign-in on returning to the original tool', async () => {
  const request = deferredRequest();
  const { user, account } = renderTool('guest', () => request.promise);
  await startSignIn(user);
  visit('/yaku');
  visit('/');
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Signing in…');
  expect(panel.queryByRole('button')).toBeNull();
  await user.keyboard('{Escape}');
  expect(account).toHaveAttribute('aria-expanded', 'false');
  await user.click(account);
  await act(() => request.reject(new Error('invalidCredentials')));
  expect(screen.getByText('Check your Username or email and password, then try again.')).toBeVisible();
  expect(panel.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(account).toHaveFocus();
  await user.click(panel.getByRole('button', { name: 'Sign in' }));
  expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeVisible();
});

it('keeps the reopened panel available for sign-out progress and reports the result in Traditional Chinese', async () => {
  const request = deferredRequest();
  const { user, account } = renderTool('signedIn', async (changeSession) => {
    changeSession('guest');
    await request.promise;
  });
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  await user.click(account);
  await user.click(await screen.findByRole('button', { name: '登出' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '登出' }));
  visit('/yaku');
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在登出…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(() => request.resolve());
  expect(screen.getByText('你已登出。')).toBeVisible();
  expect(panel.getByRole('button', { name: '登入' })).toBeEnabled();
  expect(account).toHaveFocus();
});

it('keeps the submitted sign-in busy until the matching session arrives', async () => {
  const { user, changeSession } = renderTool('guest', async () => {});
  await startSignIn(user);
  const dialog = within(screen.getByRole('dialog', { name: 'Sign in' }));
  expect(dialog.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  expect(dialog.getByRole('button', { name: 'Close' })).toBeDisabled();
  act(() => changeSession('signedIn'));
  expect(await screen.findByText('You’re signed in.')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('supersedes a pending sign-in when a different player signs in elsewhere', async () => {
  const request = deferredRequest();
  const { user, account, changeSession } = renderTool('guest', () => request.promise);
  await startSignIn(user);
  vi.stubGlobal('fetch', async () => Response.json({ username: 'south_wind', nickname: 'South Wind' }));
  act(() => changeSession('signedIn', 'clerk_other_player'));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(account);
  expect(await screen.findByText('South Wind')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sign out' }));
  await act(() => request.resolve());
  expect(screen.queryByText('You’re signed in.')).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Sign out?' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
});

it('keeps setup available on demand when a background sign-in finds a missing profile', async () => {
  const request = deferredRequest();
  const { user, account } = renderTool('guest', async (changeSession) => {
    changeSession('signedIn');
    await request.promise;
  });
  vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
  await startSignIn(user);
  visit('/yaku');
  await user.click(account);
  await act(() => request.resolve());
  expect(await screen.findByRole('button', { name: 'Retry setup' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('You’re signed in.')).toBeVisible();
});

it('keeps the panel closed on a sign-out failure and lets the player retry', async () => {
  const request = deferredRequest();
  const { user, account } = renderTool('signedIn', () => request.promise);
  await user.click(account);
  await user.click(await screen.findByRole('button', { name: 'Sign out' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }));
  visit('/yaku');
  await act(() => request.reject(new Error('Sign-out failed')));
  expect(screen.getByText('We couldn’t sign you out. Please try again.')).toBeVisible();
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('main')).toHaveFocus();
  await user.click(account);
  expect(await screen.findByRole('button', { name: 'Sign out' })).toBeEnabled();
});

it('clears an earlier notice and ignores late sign-out success after an Account change', async () => {
  const request = deferredRequest();
  const { user, account, changeSession } = renderTool('guest', async (changeSession, next) => {
    if (next === 'signedIn') changeSession(next);
    else await request.promise;
  });
  await startSignIn(user);
  expect(screen.getByText('You’re signed in.')).toBeVisible();
  await user.click(await screen.findByRole('button', { name: 'Sign out' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sign out' }));
  act(() => changeSession('signedIn', 'clerk_other_player'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('You’re signed in.')).toBeNull();
  await act(() => request.resolve());
  expect(screen.queryByText('You’re signed out.')).toBeNull();
  expect(account).toHaveAttribute('aria-expanded', 'false');
});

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
