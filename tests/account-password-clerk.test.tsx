import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClerkAPIResponseError } from '@clerk/react/errors';
import { afterEach, expect, it, vi } from 'vitest';
import ClerkAccountApp from '../src/features/accounts/ClerkAccountApp';
import { policyFixtures } from './site-policy-fixtures';

type Reset = { newPassword: string; signOutOfOtherSessions: boolean };
type ClerkLocalization = React.ComponentProps<typeof import('@clerk/react').ClerkProvider>['localization'];
type VerificationPrompt = {
  resetPassword: { password: string; signOutOfOtherSessions: boolean };
  afterVerification(result: { passwordReset?: Reset }): void;
  afterVerificationCancelled(): void;
};

const clerk = vi.hoisted(() => ({
  signedIn: true,
  recovery: {
    isLoaded: false,
    signIn: { id: '', create: vi.fn() },
    setActive: vi.fn(),
  },
  signUp: {
    id: 'sua_test', requiredFields: ['email_address', 'username', 'password'],
    legalAcceptedAt: null as number | null,
    reset: vi.fn().mockResolvedValue({ error: null }), create: vi.fn().mockResolvedValue({ error: null }),
    verifications: { sendEmailCode: vi.fn().mockResolvedValue({ error: null }) },
  },
  session: { id: 'session_one', user: { id: 'user_player' }, getToken: vi.fn().mockResolvedValue('account-session') },
  user: { id: 'user_player', updatePassword: vi.fn() },
  __internal_openReverification: vi.fn<(prompt: VerificationPrompt) => void>(),
  __internal_closeReverification: vi.fn(),
  setLocalization: vi.fn<(localization: ClerkLocalization) => void>(),
}));

vi.mock('@clerk/react', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@clerk/react')>();
  const { ClerkInstanceContext } = await import('@clerk/shared/react');
  return {
    ...sdk,
    ClerkProvider: ({ children, localization }: React.ComponentProps<typeof sdk.ClerkProvider>) => {
      clerk.setLocalization(localization);
      return (
        <ClerkInstanceContext.Provider value={{ value: clerk as unknown as ReturnType<typeof sdk.useClerk> }}>
          {children}
        </ClerkInstanceContext.Provider>
      );
    },
    useAuth: () => ({
      isLoaded: true, isSignedIn: clerk.signedIn, userId: clerk.signedIn ? clerk.user.id : null,
      sessionId: clerk.signedIn ? clerk.session.id : null,
    }),
    useSignIn: () => ({}),
    useSignUp: () => ({ signUp: clerk.signUp }),
    useClerk: () => ({ ...clerk, client: { signUp: clerk.signUp, signIn: clerk.recovery.signIn } }),
  };
});

vi.mock('@clerk/react/legacy', () => ({ useSignIn: () => clerk.recovery }));

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  clerk.signedIn = true;
  clerk.recovery.isLoaded = false;
  clerk.recovery.signIn.id = '';
  clerk.recovery.signIn.create.mockReset();
  clerk.session.id = 'session_one';
  clerk.user.id = 'user_player';
  clerk.session.user.id = clerk.user.id;
  clerk.signUp.requiredFields = ['email_address', 'username', 'password'];
  clerk.signUp.legalAcceptedAt = null;
  vi.unstubAllEnvs();
  window.localStorage?.removeItem('riichiman.language');
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function startSignup(ready: boolean) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubEnv('VITE_SIGNUP_TERMS_READY', String(ready));
  clerk.signedIn = false;
  const user = userEvent.setup();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const signup = within(screen.getByRole('dialog', { name: 'Create an account' }));
  await user.type(signup.getByRole('textbox', { name: 'Email address' }), 'guest@example.com');
  return { user, signup, send: signup.getByRole('button', { name: 'Send code' }) };
}

it('stops an open legacy form before sending the email when native consent turns on', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ termsVersion: null }))
    .mockResolvedValueOnce(Response.json({ termsVersion: 'terms-fixture-2' })));
  const { user, signup, send } = await startSignup(true);
  await user.click(send);
  expect(await signup.findByRole('alert')).toHaveTextContent(/Reload this page/);
  expect(clerk.signUp.create).not.toHaveBeenCalled();
  expect(clerk.signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
});

it('uses the legacy Clerk flow without a readiness request when the build is off', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const { user, send } = await startSignup(false);
  await user.click(send);
  expect(await screen.findByRole('dialog', { name: 'Check your email' })).toBeVisible();
  expect(fetch).not.toHaveBeenCalled();
  expect(clerk.signUp.create).toHaveBeenCalledWith({ emailAddress: 'guest@example.com' });
});

it('requires native Clerk agreement and saves the matching version before sending a code', async () => {
  const fetch = vi.fn(async (_input: string, init?: RequestInit) => init?.method === 'POST'
    ? new Response(null, { status: 204 }) : Response.json({ termsVersion: 'terms-fixture-2' }));
  vi.stubGlobal('fetch', fetch);
  const { user, signup, send } = await startSignup(true);
  const agreement = await signup.findByRole('checkbox');
  await user.click(agreement);
  await user.click(send);
  expect(await signup.findByRole('alert')).toHaveTextContent(/Reload this page/);
  expect(clerk.signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
  expect(agreement).not.toBeChecked();

  clerk.signUp.requiredFields.push('legal_accepted');
  clerk.signUp.legalAcceptedAt = Date.now();
  await user.click(agreement);
  await user.click(send);
  expect(await screen.findByRole('dialog', { name: 'Check your email' })).toBeVisible();
  expect(clerk.signUp.create).toHaveBeenLastCalledWith({ emailAddress: 'guest@example.com', legalAccepted: true });
  expect(fetch).toHaveBeenCalledWith('/api/account/signup-terms', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ signupId: 'sua_test', termsVersion: 'terms-fixture-2' }),
  }));
});

async function openRecovery() {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  clerk.signedIn = false;
  clerk.recovery.isLoaded = true;
  const user = userEvent.setup();
  const app = render(<ClerkAccountApp publishableKey="test-placeholder" />);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
  await user.type(screen.getByLabelText('Email address'), 'player@example.com');
  await user.click(screen.getByRole('button', { name: 'Send reset code' }));
  return { user, app, account };
}

it('requires fresh verification when Clerk replaces the sign-in before password submission', async () => {
  const resetPassword = vi.fn();
  const attempt = {
    id: 'sia_original',
    status: 'needs_new_password',
    resetPassword,
    async attemptFirstFactor() { return this; },
  };
  clerk.recovery.signIn.create.mockImplementation(async () => {
    clerk.recovery.signIn.id = attempt.id;
    return attempt;
  });
  const { user } = await openRecovery();
  await user.type(screen.getByLabelText('Verification code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  attempt.id = 'sia_replaced';
  clerk.recovery.signIn.id = attempt.id;
  await user.type(screen.getByLabelText('New password'), 'replacement-password');
  await user.click(screen.getByRole('button', { name: 'Reset password and sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t finish resetting your password. Please try again.');
  expect(resetPassword).not.toHaveBeenCalled();
});

it('keeps a late verification from replacing a new recovery attempt for the same email', async () => {
  let verify!: () => void;
  const oldAttempt = {
    id: 'sia_original',
    attemptFirstFactor: () => new Promise((resolve) => { verify = () => resolve({ id: 'sia_original', status: 'needs_new_password' }); }),
  };
  const newAttempt = {
    id: 'sia_fresh',
    async attemptFirstFactor({ code }: { code: string }) {
      if (code !== '654321') throw new ClerkAPIResponseError('Wrong code', {
        status: 422, data: [{ code: 'form_code_incorrect', message: 'Wrong code' }],
      });
      return { id: 'sia_fresh', status: 'needs_new_password' };
    },
  };
  clerk.recovery.signIn.create.mockImplementationOnce(async () => {
    clerk.recovery.signIn.id = oldAttempt.id;
    return oldAttempt;
  }).mockImplementationOnce(async () => {
    clerk.recovery.signIn.id = newAttempt.id;
    return newAttempt;
  });
  const { user, account } = await openRecovery();
  await user.type(screen.getByLabelText('Verification code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  visit('/yaku');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Verifying code…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(() => verify());
  expect(account).toHaveFocus();
  expect(within(screen.getByRole('main')).getByRole('status')).toBeEmptyDOMElement();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(screen.getByRole('button', { name: 'Forgot password?' }));
  await user.type(screen.getByLabelText('Email address'), 'player@example.com');
  await user.click(screen.getByRole('button', { name: 'Send reset code' }));
  const code = screen.getByLabelText('Verification code');
  expect(code).toHaveFocus();
  await user.type(code, '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('That code didn’t work. Try again or request a new code.');
  await user.clear(code);
  await user.type(code, '654321');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  expect(screen.getByLabelText('New password')).toHaveFocus();
});

it('retries only session activation after Clerk saves the password', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ nickname: 'East Wind', username: 'east_wind' }));
  const id = 'sia_reset';
  const resetPassword = vi.fn().mockResolvedValue({ id, status: 'complete', createdSessionId: 'session_one' });
  const attemptFirstFactor = vi.fn().mockResolvedValue({ id, status: 'needs_new_password', resetPassword });
  clerk.recovery.signIn.create.mockImplementation(async () => {
    clerk.recovery.signIn.id = id;
    return { id, attemptFirstFactor };
  });
  clerk.recovery.setActive.mockRejectedValueOnce(new Error('Activation failed')).mockResolvedValueOnce(undefined);
  const { user, app } = await openRecovery();
  expect(clerk.recovery.signIn.create).toHaveBeenCalledWith({
    identifier: 'player@example.com', strategy: 'reset_password_email_code',
  });
  await user.type(screen.getByLabelText('Verification code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  await user.type(screen.getByLabelText('New password'), 'replacement-password');
  const submit = screen.getByRole('button', { name: 'Reset password and sign in' });
  await user.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Your password was updated. Please sign in with your new password.');
  await user.click(submit);
  expect(resetPassword).toHaveBeenCalledOnce();
  expect(clerk.recovery.setActive).toHaveBeenCalledTimes(2);
  expect(submit).toBeDisabled();
  clerk.signedIn = true;
  app.rerender(<ClerkAccountApp publishableKey="test-placeholder" />);
  expect(await screen.findByText('Password updated. You’re signed in.')).toBeVisible();
});

async function startChange() {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ nickname: '東風', username: 'eastwind' })));
  const user = userEvent.setup();
  const app = render(<ClerkAccountApp publishableKey="test-placeholder" />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('button', { name: 'Account settings' }));
  await user.click(screen.getByRole('button', { name: 'Change password' }));
  const dialog = screen.getByRole('dialog', { name: 'Change password' });
  const form = within(dialog);
  await user.type(form.getByLabelText('Current password'), 'old');
  await user.type(form.getByLabelText('New password'), 'example password');
  return { ...app, user, form, dialog, update: form.getByRole('button', { name: 'Update password' }) };
}

function needsReverification() {
  return new ClerkAPIResponseError('Reverification required', {
    status: 403, data: [{ code: 'session_reverification_required', message: 'Reverification required' }],
  });
}

function visit(pathname: string) {
  window.history.pushState(null, '', pathname);
  fireEvent.popState(window);
}

it('reports a confirmed password change after departure and keeps the destination focused', async () => {
  let confirm!: () => void;
  clerk.user.updatePassword.mockReturnValueOnce(new Promise((resolve) => { confirm = () => resolve(clerk.user); }));
  const { user, update } = await startChange();
  await user.click(update);
  visit('/yaku');
  const main = screen.getByRole('main');
  expect(main).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  await act(async () => confirm());
  expect(within(main).getByRole('status')).toHaveTextContent('Password changed.');
  expect(main).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('aria-expanded', 'false');
});

it('reports a rejected update on the calculator and allows a retry after departure', async () => {
  let reject!: (reason: Error) => void;
  clerk.user.updatePassword.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
  const { user, update } = await startChange();
  await user.click(update);
  visit('/yaku');
  visit('/');
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  const account = screen.getByRole('button', { name: '帳號' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在更改密碼…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(async () => reject(new ClerkAPIResponseError('Password validation failed', {
    status: 422, data: [{ code: 'form_password_validation_failed', message: 'Password validation failed' }],
  })));
  expect(screen.getByText('目前的密碼不正確，請再試一次。')).toHaveAttribute('role', 'status');
  expect(screen.getByRole('button', { name: '從暗手移除一萬' })).toBeVisible();
  expect(account).toHaveFocus();
  expect(panel.getByRole('button', { name: '帳號設定' })).toBeEnabled();
});

it('keeps a late reverification request silent after leaving Change password', async () => {
  let requestVerification!: () => void;
  clerk.user.updatePassword.mockReturnValueOnce(new Promise((_, reject) => {
    requestVerification = () => reject(needsReverification());
  }));
  const { user, update } = await startChange();
  await user.click(update);
  visit('/yaku');
  await act(async () => requestVerification());
  expect(clerk.__internal_openReverification).not.toHaveBeenCalled();
  expect(within(screen.getByRole('main')).getByRole('status')).toBeEmptyDOMElement();
  await user.click(screen.getByRole('button', { name: 'Account' }));
  expect(screen.getByRole('button', { name: 'Account settings' })).toBeEnabled();
});

it('closes a visible Clerk prompt on departure and blocks its late continuation', async () => {
  clerk.user.updatePassword.mockRejectedValueOnce(needsReverification());
  const { user, update } = await startChange();
  await user.click(update);
  const prompt = clerk.__internal_openReverification.mock.lastCall![0];
  visit('/yaku');
  expect(clerk.__internal_closeReverification).toHaveBeenCalledOnce();
  await act(async () => prompt.afterVerification({}));
  expect(clerk.user.updatePassword).toHaveBeenCalledOnce();
  expect(screen.queryByRole('dialog')).toBeNull();
  const main = screen.getByRole('main');
  expect(within(main).getByRole('status')).toBeEmptyDOMElement();
  expect(main).toHaveFocus();
});

it('reports a change already saved by Clerk when the player leaves during confirmation', async () => {
  clerk.user.updatePassword.mockRejectedValueOnce(needsReverification());
  const { user, update } = await startChange();
  await user.click(update);
  const prompt = clerk.__internal_openReverification.mock.lastCall![0];
  prompt.afterVerification({ passwordReset: { newPassword: 'example password', signOutOfOtherSessions: true } });
  visit('/yaku');
  await act(async () => {});
  expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent('Password changed.');
  expect(clerk.user.updatePassword).toHaveBeenCalledOnce();
});

it('discards a late password change after another Account takes over the session', async () => {
  let confirm!: () => void;
  const originalUser = { ...clerk.user };
  clerk.user.updatePassword.mockReturnValueOnce(new Promise((resolve) => { confirm = () => resolve(originalUser); }));
  const { user, update, rerender } = await startChange();
  await user.click(update);
  visit('/yaku');
  clerk.user.id = 'user_other';
  clerk.session.user.id = clerk.user.id;
  clerk.session.id = 'session_two';
  rerender(<ClerkAccountApp publishableKey="test-placeholder" />);
  await act(async () => confirm());
  expect(within(screen.getByRole('main')).getByRole('status')).toBeEmptyDOMElement();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('switches Clerk reverification and RiichiMan together while keeping the hand and account draft', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ nickname: '東風', username: 'eastwind' })));
  const user = userEvent.setup();
  render(<ClerkAccountApp publishableKey="test-placeholder" />);
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(await screen.findByRole('button', { name: 'Account settings' }));
  const nickname = screen.getByRole('textbox', { name: 'Nickname' });
  await user.type(nickname, ' draft');

  // The selector is normally behind the modal. Trigger the language change with the draft still open.
  fireEvent.click(screen.getByRole('button', { name: 'Language' }));
  fireEvent.click(screen.getByRole('button', { name: '繁體中文' }));

  const chinese = clerk.setLocalization.mock.lastCall?.[0];
  expect(chinese?.locale).toBe('zh-TW');
  expect(chinese?.reverification?.password?.title).toMatch(/身分/);
  expect(chinese?.reverification?.resetPasswordCode?.title__saveNewPassword_email).toBe('查看你的電子郵件');
  expect(screen.getByRole('button', { name: '從暗手移除一萬' })).toBeVisible();
  expect(nickname).toBeVisible();
  expect(nickname).toHaveValue('東風 draft');

  fireEvent.click(screen.getByRole('button', { name: '語言' }));
  fireEvent.click(screen.getByRole('button', { name: 'English' }));
  expect(clerk.setLocalization.mock.lastCall?.[0]?.locale).toBe('en-US');
  expect(screen.getByRole('textbox', { name: 'Nickname' })).toBe(nickname);
});

it('returns to the masked form on Clerk cancellation, then accepts a password already saved during reverification', async () => {
  clerk.user.updatePassword.mockRejectedValue(needsReverification());
  const { user, form, dialog, update } = await startChange();
  await user.click(update);
  expect(dialog).not.toBeVisible();
  expect(clerk.user.updatePassword).toHaveBeenCalledExactlyOnceWith({
    currentPassword: 'old', newPassword: 'example password', signOutOfOtherSessions: true,
  });
  const first = clerk.__internal_openReverification.mock.lastCall?.[0];
  expect(first?.resetPassword).toEqual({ password: 'example password', signOutOfOtherSessions: true });
  await act(async () => first?.afterVerificationCancelled());
  expect(dialog).toBeVisible();
  expect(update).toBeEnabled();
  expect(form.getByLabelText('Current password')).toHaveFocus();
  expect(form.getByLabelText('New password')).toHaveAttribute('type', 'password');
  expect(form.queryByText('Password changed.')).toBeNull();
  expect(clerk.user.updatePassword).toHaveBeenCalledTimes(1);

  await user.click(update);
  const second = clerk.__internal_openReverification.mock.lastCall?.[0];
  await act(async () => second?.afterVerification({
    passwordReset: { newPassword: 'example password', signOutOfOtherSessions: true },
  }));
  expect(await screen.findByText('Password changed.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Change password' })).toHaveFocus();
  expect(clerk.user.updatePassword).toHaveBeenCalledTimes(2);
});

it('shows the Clerk Development wrong-current-password response on the current password field', async () => {
  clerk.user.updatePassword.mockRejectedValueOnce(new ClerkAPIResponseError('Password validation failed', {
    status: 422, data: [{ code: 'form_password_validation_failed', message: 'Password validation failed' }],
  }));
  const { user, form, update } = await startChange();
  await user.click(update);
  expect(form.getByLabelText('Current password')).toHaveAccessibleDescription('Your current password is incorrect. Try again.');
  expect(form.getByLabelText('Current password')).toHaveFocus();
  expect(form.getByLabelText('New password')).not.toHaveAccessibleDescription(/incorrect/);
});

it('keeps a single submission pending and resumes the original change after ordinary reverification', async () => {
  clerk.user.updatePassword.mockRejectedValueOnce(needsReverification()).mockResolvedValueOnce(clerk.user);
  const { form, update } = await startChange();
  await act(async () => {
    fireEvent.submit(update.closest('form')!);
    fireEvent.submit(update.closest('form')!);
  });
  expect(clerk.user.updatePassword).toHaveBeenCalledTimes(1);
  expect(update).toBeDisabled();
  const prompt = clerk.__internal_openReverification.mock.lastCall?.[0];
  await act(async () => prompt?.afterVerification({}));
  expect(await form.findByText('Password changed.')).toBeVisible();
  expect(clerk.user.updatePassword).toHaveBeenCalledTimes(2);
  expect(clerk.user.updatePassword).toHaveBeenLastCalledWith({
    currentPassword: 'old', newPassword: 'example password', signOutOfOtherSessions: true,
  });
});

it('abandons a pending update and any Clerk prompt when the Account UI unmounts', async () => {
  clerk.user.updatePassword.mockRejectedValue(needsReverification());
  const { user, update, unmount } = await startChange();
  await user.click(update);
  const prompt = clerk.__internal_openReverification.mock.lastCall?.[0];
  expect(prompt).toBeDefined();
  unmount();
  expect(clerk.__internal_closeReverification).toHaveBeenCalledOnce();
  await act(async () => prompt?.afterVerification({}));
  expect(clerk.user.updatePassword).toHaveBeenCalledTimes(1);
});
