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
  window.history.replaceState(null, '', '/');
  window.localStorage?.removeItem('riichiman.language');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const returningPlayer = { username: 'east_wind', nickname: 'East Wind' };
const verifiedEmail = 'player@example.com';

function renderTool(initiallySignedIn = false, signOut = async (becomeGuest: () => void) => { becomeGuest(); },
  pending?: { send?: Promise<void>; resend?: Promise<void>; reset?: Promise<void>; activation?: Promise<void> }) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    if (path === '/api/account/profile' && (options.method ?? 'GET') === 'GET'
      && new Headers(options.headers).get('Authorization') === 'Bearer existing-session') {
      return Response.json(returningPlayer);
    }
    return new Response(null, { status: 404 });
  });

  let nextCode = '123456';
  function TestApp() {
    const [signedIn, setSignedIn] = useState(initiallySignedIn);
    let requestedEmail = '';
    let currentCode = '';
    let recoveryVerified = false;
    const auth: AccountAuth = {
      status: signedIn ? 'signedIn' : 'guest',
      subject: signedIn ? 'clerk_returning_player' : undefined,
      getToken: async () => signedIn ? 'existing-session' : null,
      signInWithPassword: vi.fn(),
      signOut: () => signOut(() => setSignedIn(false)),
      changePassword: vi.fn(),
      beginSignup: vi.fn(),
      verifyEmailCode: vi.fn(),
      resendEmailCode: vi.fn(),
      finishSignup: vi.fn(),
      passwordRecovery: () => ({
        async requestCode(email) {
          await pending?.send;
          currentCode = nextCode;
          nextCode = '654321';
          requestedEmail = email;
          recoveryVerified = false;
        },
        async resendCode() {
          await pending?.resend;
          currentCode = '654321';
        },
        async verifyCode(code) {
          if (requestedEmail !== verifiedEmail || currentCode !== code) throw new Error('verificationInvalid');
          recoveryVerified = true;
        },
        async finish(password, expectSession) {
          if (recoveryVerified && password === 'disclosed-field') throw new Error('passwordCompromised');
          if (!recoveryVerified || password !== 'replacement-password') throw new Error('passwordInvalid');
          await pending?.reset;
          expectSession('clerk_returning_player');
          await pending?.activation;
          setSignedIn(true);
        },
      }),
    };
    return <App accountAuth={auth} />;
  }

  render(<TestApp />);
  return userEvent.setup();
}

async function openChangePassword(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('button', { name: 'Account settings' }));
  const settings = within(screen.getByRole('dialog', { name: 'Account settings' }));
  await user.clear(settings.getByLabelText('Username'));
  await user.type(settings.getByLabelText('Username'), 'south_wind');
  await user.clear(settings.getByLabelText('Nickname'));
  await user.type(settings.getByLabelText('Nickname'), 'South Wind');
  await user.click(settings.getByRole('button', { name: 'Change password' }));
  return within(screen.getByRole('dialog', { name: 'Change password' }));
}

it('cancels the password reset confirmation without signing out or losing Account settings drafts', async () => {
  const user = renderTool(true);
  const change = await openChangePassword(user);
  await user.type(change.getByLabelText('Current password'), 'sample-current-password');
  await user.type(change.getByLabelText('New password'), 'sample-new-password');
  await user.click(change.getByRole('button', { name: 'Show current password' }));
  await user.click(change.getByRole('button', { name: 'Forgot password?' }));

  const confirmationDialog = screen.getByRole('dialog', { name: 'Reset your password?' });
  expect(confirmationDialog).toHaveAccessibleDescription('To reset your password by email, you’ll sign out of this browser first.');
  const confirmation = within(confirmationDialog);
  expect(confirmation.queryByLabelText('Current password')).toBeNull();
  expect(confirmation.queryByLabelText('New password')).toBeNull();
  expect(confirmation.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await user.keyboard('{Enter}');

  const returned = within(screen.getByRole('dialog', { name: 'Change password' }));
  expect(returned.getByRole('button', { name: 'Forgot password?' })).toHaveFocus();
  expect(returned.getByLabelText('Current password')).toHaveValue('');
  expect(returned.getByLabelText('Current password')).toHaveAttribute('type', 'password');
  expect(returned.getByLabelText('New password')).toHaveValue('');
  await user.click(returned.getByRole('button', { name: 'Back' }));

  const settings = within(screen.getByRole('dialog', { name: 'Account settings' }));
  expect(settings.getByLabelText('Username')).toHaveValue('south_wind');
  expect(settings.getByLabelText('Nickname')).toHaveValue('South Wind');
});

it.each(['signOut', 'guest'] as const)('retries sign-out and completes recovery when %s becomes ready first', async (readyFirst) => {
  let firstAttempt = true;
  let becomeGuest!: () => void;
  let finishSignOut!: () => void;
  const user = renderTool(true, async (updateSession) => {
    if (firstAttempt) {
      firstAttempt = false;
      throw new Error('Sign-out failed');
    }
    becomeGuest = updateSession;
    await new Promise<void>((resolve) => { finishSignOut = resolve; });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  const change = await openChangePassword(user);
  await user.click(change.getByRole('button', { name: 'Forgot password?' }));

  const confirmation = within(screen.getByRole('dialog', { name: 'Reset your password?' }));
  const continueButton = confirmation.getByRole('button', { name: 'Sign out and continue' });
  await user.click(continueButton);
  expect(await confirmation.findByRole('alert')).toHaveTextContent('We couldn’t sign you out. Please try again.');
  expect(screen.queryByRole('dialog', { name: 'Reset your password' })).toBeNull();
  expect(continueButton).toBeEnabled();
  expect(confirmation.getByRole('button', { name: 'Cancel' })).toBeEnabled();

  await user.click(continueButton);
  await act(async () => { (readyFirst === 'signOut' ? finishSignOut : becomeGuest)(); });
  expect(screen.getByRole('dialog', { name: 'Reset your password?' })).toBeVisible();
  expect(continueButton).toBeDisabled();
  expect(screen.queryByRole('dialog', { name: 'Reset your password' })).toBeNull();
  await act(async () => { (readyFirst === 'signOut' ? becomeGuest : finishSignOut)(); });

  const recovery = within(screen.getByRole('dialog', { name: 'Reset your password' }));
  const email = recovery.getByRole('textbox', { name: 'Email address' });
  expect(email).toHaveFocus();
  expect(email).toHaveValue('');
  expect(screen.queryByText('Your session ended. You can keep using the calculator.')).toBeNull();
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
  await user.type(email, verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  const code = recovery.getByRole('textbox', { name: 'Verification code' });
  expect(code).toHaveAccessibleDescription('If player@example.com belongs to an account, we’ll send a code there.');
  await user.type(code, '123456');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));
  await user.type(recovery.getByLabelText('New password'), 'replacement-password');
  await user.click(recovery.getByRole('button', { name: 'Reset password and sign in' }));

  expect(await screen.findByText('East Wind')).toBeVisible();
  expect(screen.getByText('Password updated. You’re signed in.')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});

it.each(['signOut', 'guest'] as const)('reports sign-out without opening recovery after departure when %s arrives first', async (readyFirst) => {
  let becomeGuest!: () => void;
  let finishSignOut!: () => void;
  const signOut = vi.fn(async (updateSession: () => void) => {
    becomeGuest = updateSession;
    await new Promise<void>((resolve) => { finishSignOut = resolve; });
  });
  const user = renderTool(true, signOut);
  const change = await openChangePassword(user);
  await user.click(change.getByRole('button', { name: 'Forgot password?' }));
  const submit = screen.getByRole('button', { name: 'Sign out and continue' });
  await user.click(submit);
  await user.click(submit);
  expect(signOut).toHaveBeenCalledOnce();
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  const main = screen.getByRole('main');
  expect(main).toHaveFocus();
  await act(async () => { (readyFirst === 'signOut' ? finishSignOut : becomeGuest)(); });
  expect(within(main).getByRole('status')).toBeEmptyDOMElement();
  expect(screen.queryByRole('dialog')).toBeNull();
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Signing out…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(async () => { (readyFirst === 'signOut' ? becomeGuest : finishSignOut)(); });
  expect(within(main).getByRole('status')).toHaveTextContent('You’re signed out.');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveFocus();
  expect(panel.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});

it('reports a failed recovery sign-out in Traditional Chinese and restores the settings action', async () => {
  let failSignOut!: () => void;
  const user = renderTool(true, async () => new Promise<void>((_, reject) => {
    failSignOut = () => reject(new Error('Sign-out failed'));
  }));
  const change = await openChangePassword(user);
  await user.click(change.getByRole('button', { name: 'Forgot password?' }));
  await user.click(screen.getByRole('button', { name: 'Sign out and continue' }));
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  const account = screen.getByRole('button', { name: '帳號' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在登出…');
  await act(async () => failSignOut());
  expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('暫時無法登出，請再試一次。');
  expect(account).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(panel.getByRole('button', { name: '帳號設定' })).toBeEnabled();
});

async function openRecovery(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Sign in' })).getByRole('button', { name: 'Forgot password?' }));
  return within(screen.getByRole('dialog', { name: 'Reset your password' }));
}

async function verifyEmail(user: ReturnType<typeof userEvent.setup>) {
  const recovery = await openRecovery(user);
  await user.type(recovery.getByRole('textbox', { name: 'Email address' }), verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  await user.type(recovery.getByRole('textbox', { name: 'Verification code' }), '123456');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));
  return recovery;
}

async function submitReset(user: ReturnType<typeof userEvent.setup>) {
  const recovery = await verifyEmail(user);
  await user.type(recovery.getByLabelText('New password'), 'replacement-password');
  await user.click(recovery.getByRole('button', { name: 'Reset password and sign in' }));
}

it('reports the reset on the destination without reopening Account or shifting focus', async () => {
  let activate!: () => void;
  const user = renderTool(false, undefined, { activation: new Promise<void>((resolve) => { activate = resolve; }) });
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  await submitReset(user);
  window.history.pushState(null, '', '/');
  fireEvent.popState(window);
  const main = screen.getByRole('main');
  expect(main).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  const tile = screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' });
  fireEvent.click(tile);
  tile.focus();
  await act(() => activate());
  expect(within(main).getByText('Password updated. You’re signed in.')).toHaveRole('status');
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('aria-expanded', 'false');
  expect(tile).toHaveFocus();
  expect(await screen.findByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});

it('reports a saved password when activation fails and restores Guest actions in Traditional Chinese', async () => {
  let fail!: () => void;
  const user = renderTool(false, undefined, { activation: new Promise<void>((_, reject) => {
    fail = () => reject(new Error('activationFailed'));
  }) });
  await submitReset(user);
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  const account = screen.getByRole('button', { name: '帳號' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在重設密碼…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(() => fail());
  expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('你的密碼已更新，請使用新密碼登入。');
  expect(panel.getByRole('button', { name: '登入' })).toBeEnabled();
  expect(account).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each([
  ['send', 'Sending verification code…'],
  ['resend', 'Resending verification code…'],
] as const)('keeps a pending %s silent on departure and blocks competing actions', async (action, progress) => {
  let settle!: () => void;
  const request = new Promise<void>((resolve, reject) => {
    settle = action === 'send' ? resolve : () => reject(new Error('rateLimited'));
  });
  const user = renderTool(false, undefined, { [action]: request });
  const recovery = await openRecovery(user);
  await user.type(recovery.getByLabelText('Email address'), verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  if (action === 'resend') await user.click(recovery.getByRole('button', { name: 'Resend code' }));
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent(progress);
  expect(panel.queryByRole('button')).toBeNull();
  await act(() => settle());
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(within(screen.getByRole('main')).getByRole('status')).toBeEmptyDOMElement();
  expect(panel.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(account).toHaveFocus();
});

it('restores Guest actions and reports a rejected password after returning to the same tool', async () => {
  let rejectPassword!: () => void;
  const user = renderTool(false, undefined, { reset: new Promise<void>((_, reject) => {
    rejectPassword = () => reject(new Error('passwordInvalid'));
  }) });
  await submitReset(user);
  window.history.pushState(null, '', '/yaku');
  fireEvent.popState(window);
  window.history.pushState(null, '', '/');
  fireEvent.popState(window);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Resetting password…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(() => rejectPassword());
  expect(screen.getByText('Choose a stronger password and try again.')).toHaveRole('status');
  expect(panel.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  expect(account).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it.each(['Close', 'Escape', 'navigation'])('requires new verification after %s on the new password screen', async (leave) => {
  const user = renderTool();
  const recovery = await verifyEmail(user);
  expect(recovery.getByLabelText('New password')).toHaveFocus();
  if (leave === 'Close') await user.click(recovery.getByRole('button', { name: 'Close' }));
  if (leave === 'Escape') fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  if (leave === 'navigation') {
    window.history.pushState(null, '', '/yaku');
    fireEvent.popState(window);
  }
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Dismiss account status' })).toBeNull();
  const restarted = await openRecovery(user);
  const email = restarted.getByLabelText('Email address');
  expect(email).toHaveFocus();
  await user.type(email, verifiedEmail);
  await user.click(restarted.getByRole('button', { name: 'Send reset code' }));
  const code = restarted.getByLabelText('Verification code');
  await user.type(code, '123456');
  await user.click(restarted.getByRole('button', { name: 'Verify code' }));
  expect(await restarted.findByRole('alert')).toHaveTextContent('That code didn’t work. Try again or request a new code.');
  await user.clear(code);
  await user.type(code, '654321');
  await user.click(restarted.getByRole('button', { name: 'Verify code' }));
  expect(restarted.getByLabelText('New password')).toHaveFocus();
});

it('opens recovery in the Account dialog and gives a neutral code confirmation', async () => {
  const user = renderTool();
  const recovery = await openRecovery(user);
  const email = recovery.getByRole('textbox', { name: 'Email address' });
  expect(email).toHaveFocus();
  await user.type(email, verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));

  const code = recovery.getByRole('textbox', { name: 'Verification code' });
  expect(code).toHaveAccessibleDescription('If player@example.com belongs to an account, we’ll send a code there.');
  expect(code).toHaveFocus();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
});

it('reveals the new password for reset and masks it again when validation rejects it', async () => {
  const user = renderTool();
  const recovery = await openRecovery(user);
  await user.type(recovery.getByRole('textbox', { name: 'Email address' }), verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  await user.type(recovery.getByRole('textbox', { name: 'Verification code' }), '123456');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));

  const password = recovery.getByLabelText('New password');
  expect(password).toHaveAttribute('type', 'password');
  expect(password).toHaveAttribute('autocomplete', 'new-password');
  await user.type(password, 'short-sample');
  await user.click(recovery.getByRole('button', { name: 'Show new password' }));
  expect(recovery.getByRole('button', { name: 'Hide new password' })).toBeVisible();
  expect(password).toHaveAttribute('type', 'text');
  expect(password).toHaveValue('short-sample');

  await user.click(recovery.getByRole('button', { name: 'Reset password and sign in' }));
  expect(recovery.getByRole('alert')).toHaveTextContent('At least 15 characters.');
  expect(password).toHaveAttribute('type', 'password');
  expect(password).toHaveValue('short-sample');
});

it('lets a player change the email, resend the code, and retry an incorrect code', async () => {
  const user = renderTool();
  const recovery = await openRecovery(user);
  const email = recovery.getByRole('textbox', { name: 'Email address' });
  await user.type(email, 'missing@example.com');
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  expect(recovery.getByRole('textbox', { name: 'Verification code' }))
    .toHaveAccessibleDescription('If missing@example.com belongs to an account, we’ll send a code there.');
  await user.click(recovery.getByRole('button', { name: 'Change email' }));

  const changedEmail = recovery.getByRole('textbox', { name: 'Email address' });
  expect(changedEmail).toHaveFocus();
  await user.clear(changedEmail);
  await user.type(changedEmail, verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  const code = recovery.getByRole('textbox', { name: 'Verification code' });
  await user.type(code, '111111');
  await user.click(recovery.getByRole('button', { name: 'Resend code' }));
  expect(code).toHaveFocus();
  expect(code).toHaveValue('');
  expect(recovery.getByText('If the address belongs to an account, we’ll send another code.')).toBeVisible();

  await user.type(code, '123456');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));
  expect(await recovery.findByRole('alert')).toHaveTextContent('That code didn’t work. Try again or request a new code.');
  await user.clear(code);
  await user.type(code, '654321');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));
  expect(recovery.getByLabelText('New password')).toHaveFocus();
});

it('signs in to the existing Account with the new password and preserves the concealed hand', async () => {
  const user = renderTool();
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  const recovery = await openRecovery(user);
  await user.type(recovery.getByRole('textbox', { name: 'Email address' }), verifiedEmail);
  await user.click(recovery.getByRole('button', { name: 'Send reset code' }));
  await user.type(recovery.getByRole('textbox', { name: 'Verification code' }), '123456');
  await user.click(recovery.getByRole('button', { name: 'Verify code' }));
  const password = recovery.getByLabelText('New password');
  const reset = recovery.getByRole('button', { name: 'Reset password and sign in' });
  expect(password).toHaveAccessibleDescription('At least 15 characters. 0 characters');
  expect(password).toHaveAttribute('aria-invalid', 'false');

  await user.type(password, 'longer-but-wea');
  expect(password).toHaveAccessibleDescription('At least 15 characters. 14 characters');
  expect(password).toBeInvalid();
  expect(recovery.queryByRole('alert')).toBeNull();
  await user.click(reset);
  expect(await recovery.findByRole('alert')).toHaveTextContent('At least 15 characters.');
  await user.type(password, '́');
  expect(password).toHaveAccessibleDescription('At least 15 characters. 15 characters');
  expect(password).toBeValid();
  await user.click(reset);
  expect(await recovery.findByRole('alert')).toHaveTextContent('Choose a stronger password and try again.');

  await user.clear(password);
  await user.type(password, 'disclosed-field');
  await user.click(reset);
  expect(await recovery.findByRole('alert')).toHaveTextContent('This password appeared in a data breach. Choose a different password.');
  expect(password).toBeInvalid();
  expect(password).toHaveFocus();

  await user.clear(password);
  await user.type(password, 'replacement-password');
  await user.click(reset);

  const profile = within(await screen.findByRole('region', { name: 'Account' }));
  expect(await profile.findByText('East Wind')).toBeVisible();
  expect(profile.getByText('east_wind')).toBeVisible();
  expect(screen.getByText('Password updated. You’re signed in.')).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveFocus();
  expect(window.location.pathname).toBe('/');
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});
