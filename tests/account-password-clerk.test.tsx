import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClerkAPIResponseError } from '@clerk/react/errors';
import { afterEach, expect, it, vi } from 'vitest';
import ClerkAccountApp from '../src/features/accounts/ClerkAccountApp';
import { policyFixtures } from './site-policy-fixtures';
import { visit } from './account-helpers';

type Reset = { newPassword: string; signOutOfOtherSessions: boolean };
type ClerkLocalization = React.ComponentProps<typeof import('@clerk/react').ClerkProvider>['localization'];
type VerificationPrompt = {
  resetPassword: { password: string; signOutOfOtherSessions: boolean };
  afterVerification(result: { passwordReset?: Reset }): void;
  afterVerificationCancelled(): void;
};

const clerk = vi.hoisted(() => ({
  signedIn: true,
  clientSignup: undefined as { id?: string; status: string | null } | undefined,
  signIn: {
    password: vi.fn(), finalize: vi.fn(), status: 'complete', createdSessionId: 'session_one',
  },
  reload: vi.fn().mockResolvedValue({}),
  recovery: {
    isLoaded: false,
    signIn: { id: '', create: vi.fn() },
    setActive: vi.fn(),
  },
  signUp: {
    id: 'sua_test', requiredFields: ['email_address', 'username', 'password'],
    status: 'missing_requirements',
    missingFields: ['username', 'password'],
    legalAcceptedAt: null as number | null,
    reset: vi.fn().mockResolvedValue({ error: null }), create: vi.fn().mockResolvedValue({ error: null }),
    update: vi.fn(), finalize: vi.fn(),
    verifications: {
      emailAddress: { status: 'unverified' },
      sendEmailCode: vi.fn().mockResolvedValue({ error: null }),
      verifyEmailCode: vi.fn(),
    },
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
    useSignIn: () => ({ signIn: clerk.signIn }),
    useSignUp: () => ({ signUp: clerk.signUp }),
    useClerk: () => ({ ...clerk, client: {
      get signUp() { return clerk.clientSignup ?? clerk.signUp; },
      signIn: clerk.recovery.signIn, reload: clerk.reload,
    } }),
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
  clerk.clientSignup = undefined;
  clerk.recovery.isLoaded = false;
  clerk.recovery.signIn.id = '';
  clerk.recovery.signIn.create.mockReset();
  clerk.session.id = 'session_one';
  clerk.user.id = 'user_player';
  clerk.session.user.id = clerk.user.id;
  clerk.signUp.verifications.emailAddress.status = 'unverified';
  clerk.signUp.status = 'missing_requirements';
  clerk.signUp.missingFields = ['username', 'password'];
  clerk.signUp.verifications.sendEmailCode.mockReset().mockResolvedValue({ error: null });
  clerk.signUp.verifications.verifyEmailCode.mockReset();
  clerk.signUp.requiredFields = ['email_address', 'username', 'password'];
  clerk.signUp.legalAcceptedAt = null;
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage?.removeItem('riichiman.language');
  window.localStorage?.removeItem('riichiman:signup');
});

async function startSignup(ready: boolean) {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubEnv('VITE_SIGNUP_TERMS_READY', String(ready));
  clerk.signedIn = false;
  clerk.signUp.id = '';
  let count = 0;
  clerk.signUp.create.mockImplementation(async () => {
    clerk.signUp.id = ++count === 1 ? 'sua_test' : 'sua_test_' + count;
    return { error: null };
  });
  const user = userEvent.setup();
  const page = render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const signup = within(screen.getByRole('dialog', { name: 'Create an account' }));
  await user.type(signup.getByRole('textbox', { name: 'Email address' }), 'guest@example.com');
  return { user, page, signup, send: signup.getByRole('button', { name: 'Send code' }) };
}

function browserStorage() {
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
  });
}

async function verifySignup(terms = false, readOnlyStorage = false) {
  browserStorage();
  if (readOnlyStorage) {
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
  }
  const { user, page, signup, send } = await startSignup(terms);
  if (terms) await user.click(await signup.findByRole('checkbox'));
  clerk.signUp.verifications.verifyEmailCode.mockImplementationOnce(async () => {
    clerk.signUp.verifications.emailAddress.status = 'verified';
    return { error: null };
  });
  await user.click(send);
  await user.type(await signup.findByLabelText('Verification code'), '123456');
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  await screen.findByRole('dialog', { name: 'Set up your account' });
  return { user, page };
}

it('resumes verified setup on the current page when browser storage is full and honors leaving', async () => {
  const { user, page } = await verifySignup(false, true);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Finish account setup' }));
  expect(await screen.findByRole('dialog', { name: 'Set up your account' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Continue as Guest' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue as Guest' }));
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  page.unmount();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'false');
});

it('offers verified setup with empty fields after reloading the same browser', async () => {
  const { user, page } = await verifySignup();
  await user.type(screen.getByLabelText('Username'), 'EastWind');
  await user.type(screen.getByLabelText(/Nickname/), 'East');
  await user.type(screen.getByLabelText('Password'), 'example-password-1');
  page.unmount();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  const account = screen.getByRole('button', { name: 'Account' });
  expect(account).toHaveAccessibleDescription('Account setup is incomplete.');
  expect(account).toHaveAttribute('data-setup-needed', 'true');
  await user.click(account);
  expect(screen.getByText('Your email is verified. Finish setting up your account, or continue using the tools as a Guest.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Finish account setup' }));
  expect(await screen.findByRole('dialog', { name: 'Set up your account' })).toBeVisible();
  expect(screen.getByLabelText('Username')).toHaveFocus();
  expect(screen.getByLabelText('Username')).toHaveValue('');
  expect(screen.getByLabelText(/Nickname/)).toHaveValue('');
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(clerk.signUp.verifications.sendEmailCode).toHaveBeenCalledOnce();
});

it('keeps verification when cancelling and forgets it across reloads when continuing as Guest', async () => {
  const { user, page } = await verifySignup();
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Continue as Guest' }));
  const dialog = screen.getByRole('dialog', { name: 'Leave sign-up?' });
  expect(dialog).toHaveAccessibleDescription('You can keep using RiichiMan as a Guest. If you sign up later, you’ll need to verify your email again with a new code.');
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Finish account setup' })).toBeVisible();
  expect(account).toHaveAttribute('data-setup-needed', 'true');
  await user.click(screen.getByRole('button', { name: 'Continue as Guest' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Continue as Guest' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveFocus();
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  await user.click(account);
  expect(screen.getByRole('button', { name: 'Create an account' })).toBeVisible();
  page.unmount();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'false');
});

it('rechecks Clerk when another tab verifies an email and removes setup when that tab leaves', async () => {
  browserStorage();
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  clerk.signedIn = false;
  clerk.signUp.id = 'sua_test';
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  const account = screen.getByRole('button', { name: 'Account' });
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  clerk.reload.mockImplementationOnce(async () => {
    clerk.signUp.verifications.emailAddress.status = 'verified';
  });
  const key = 'riichiman:signup';
  window.localStorage.setItem(key, 'sua_test');
  fireEvent(window, new StorageEvent('storage', { key, newValue: 'sua_test' }));
  await userEvent.click(account);
  expect(await screen.findByRole('button', { name: 'Finish account setup' })).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Finish account setup' }));
  expect(await screen.findByRole('dialog', { name: 'Set up your account' })).toBeVisible();
  window.localStorage.removeItem(key);
  fireEvent(window, new StorageEvent('storage', { key, oldValue: 'sua_test' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  await userEvent.click(account);
  expect(screen.getByRole('button', { name: 'Create an account' })).toBeVisible();
});

it.each(['replaced', 'expired', 'unavailable', 'complete', 'unverified'])('starts fresh when the attempt is %s on resumption', async (state) => {
  const { user } = await verifySignup();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  clerk.reload.mockImplementationOnce(async () => {
    if (state === 'replaced') clerk.signUp.id = 'sua_new';
    if (state === 'expired') clerk.signUp.status = 'abandoned';
    if (state === 'unavailable') throw new Error('Not available');
    if (state === 'complete') clerk.signUp.missingFields = [];
    if (state === 'unverified') clerk.signUp.verifications.emailAddress.status = 'unverified';
    return {};
  });
  await user.click(screen.getByRole('button', { name: 'Finish account setup' }));
  expect(await screen.findByRole('button', { name: 'Create an account' })).toBeVisible();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'false');
});

it('never sends credentials to a replacement sign-up after resuming', async () => {
  const { user } = await verifySignup();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Finish account setup' }));
  await user.type(await screen.findByLabelText('Username'), 'EastWind');
  await user.type(screen.getByLabelText('Password'), 'example-password-1');
  clerk.reload.mockImplementationOnce(async () => {
    clerk.signUp.id = 'sua_replacement';
    return {};
  });
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  expect(clerk.signUp.update).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'false');
});

it('offers a late verification after leaving without reopening the dialog', async () => {
  browserStorage();
  const { user, signup, send } = await startSignup(false);
  let verify!: (result: { error: null }) => void;
  clerk.signUp.verifications.verifyEmailCode.mockReturnValueOnce(new Promise((resolve) => { verify = resolve; }));
  await user.click(send);
  await user.type(await signup.findByLabelText('Verification code'), '123456');
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  visit('/yaku');
  await act(async () => {
    clerk.signUp.verifications.emailAddress.status = 'verified';
    verify({ error: null });
  });
  const account = screen.getByRole('button', { name: 'Account' });
  expect(account).toHaveAttribute('data-setup-needed', 'true');
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(account);
  expect(screen.getByRole('button', { name: 'Finish account setup' })).toBeVisible();
});

it('recognizes a submitted code Clerk verified before the old page received its result', async () => {
  browserStorage();
  const { user, page, signup, send } = await startSignup(false);
  clerk.signUp.verifications.verifyEmailCode.mockReturnValueOnce(new Promise(() => {}));
  await user.click(send);
  await user.type(await signup.findByLabelText('Verification code'), '123456');
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  page.unmount();
  clerk.signUp.verifications.emailAddress.status = 'verified';
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'true');
});

it('preserves setup through cancelled and failed sign-in but retires it once another Account signs in', async () => {
  const { user, page } = await verifySignup();
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(account);
  expect(screen.getByRole('button', { name: 'Finish account setup' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  await user.type(screen.getByLabelText('Username or email'), 'other_player');
  await user.type(screen.getByLabelText('Password'), 'example-password-1');
  clerk.signIn.password.mockResolvedValueOnce({ error: new Error('Sign-in failed') });
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(account).toHaveAttribute('data-setup-needed', 'true');
  clerk.signIn.password.mockResolvedValueOnce({ error: null });
  clerk.signIn.finalize.mockResolvedValueOnce({ error: null });
  vi.stubGlobal('fetch', async () => Response.json({ username: 'other_player', nickname: 'Other player' }));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  clerk.signedIn = true;
  page.rerender(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(await screen.findByText('Other player')).toBeVisible();
  clerk.signedIn = false;
  page.rerender(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  page.unmount();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'false');
});

it.each([true, false])('finishes a resumed sign-up with the original acceptance and typed Username (Terms enabled: %s)', async (terms) => {
  const receipts: unknown[] = [];
  let version = 'terms-fixture-2';
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/account/signup-terms') {
      if (init?.method !== 'POST') return Response.json({ termsVersion: version });
      receipts.push(JSON.parse(String(init.body)));
      return new Response(null, { status: 204 });
    }
    return Response.json({ username: 'eastwind', nickname: JSON.parse(String(init?.body)).nickname });
  });
  if (terms) {
    clerk.signUp.requiredFields.push('legal_accepted');
    clerk.signUp.legalAcceptedAt = Date.now();
  }
  const { user, page } = await verifySignup(terms);
  version = 'terms-fixture-3';
  page.unmount();
  const app = <ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />;
  const resumed = render(app);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Finish account setup' }));
  await user.type(await screen.findByLabelText('Username'), 'EastWind');
  await user.type(screen.getByLabelText('Password'), 'example-password-1');
  clerk.signUp.update.mockImplementationOnce(async () => {
    // Clerk clears the client slot on creation while the submitted resource still has the completed attempt.
    clerk.clientSignup = { status: null };
    Object.assign(clerk.signUp, {
      status: 'complete', missingFields: [], createdUserId: clerk.user.id, createdSessionId: clerk.session.id,
    });
    return { error: null };
  });
  clerk.signUp.finalize.mockResolvedValueOnce({ error: null });
  await user.click(screen.getByRole('button', { name: 'Create account' }));
  clerk.signedIn = true;
  resumed.rerender(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(await screen.findByText('EastWind')).toBeVisible();
  expect(screen.getByText('eastwind')).toBeVisible();
  expect(account).toHaveAttribute('data-signed-in', 'true');
  expect(account).toHaveAttribute('data-setup-needed', 'false');
  expect(clerk.signUp.update).toHaveBeenCalledExactlyOnceWith({ username: 'eastwind', password: 'example-password-1' });
  expect(receipts).toEqual(terms ? [{ signupId: 'sua_test', termsVersion: 'terms-fixture-2' }] : []);
});

it('closes the old confirmation when a different verified sign-up arrives', async () => {
  const { user, page } = await verifySignup();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Continue as Guest' }));
  const key = 'riichiman:signup';
  clerk.signUp.id = 'sua_replacement';
  window.localStorage.setItem(key, clerk.signUp.id);
  await act(async () => {
    fireEvent(window, new StorageEvent('storage', { key, newValue: clerk.signUp.id, oldValue: 'sua_test' }));
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'true');
  page.unmount();
  render(<ClerkAccountApp publishableKey="test-placeholder" policies={policyFixtures} />);
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('data-setup-needed', 'true');
});

it('announces verified setup and the Guest confirmation in Traditional Chinese', async () => {
  const { user } = await verifySignup();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  const account = screen.getByRole('button', { name: '帳號' });
  expect(account).toHaveAccessibleDescription('尚未完成帳號設定。');
  await user.click(account);
  expect(screen.getByText('你的電子郵件已驗證。請完成帳號設定，或以訪客身分繼續使用工具。')).toBeVisible();
  expect(screen.getByRole('button', { name: '完成帳號設定' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: '以訪客身分繼續' }));
  expect(screen.getByRole('dialog', { name: '要放棄註冊嗎？' })).toHaveAccessibleDescription(
    '你仍可用訪客身分使用 RiichiMan。日後若要註冊，需使用新的驗證碼重新驗證電子郵件。',
  );
  expect(screen.getByRole('button', { name: '取消' })).toHaveFocus();
});

it('requires a new agreement and receipt when changing back to the same email', async () => {
  const receipts: string[] = [];
  vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json({ termsVersion: 'terms-fixture-2' });
    receipts.push(JSON.parse(String(init.body)).signupId);
    return new Response(null, { status: 204 });
  });
  clerk.signUp.requiredFields.push('legal_accepted');
  clerk.signUp.legalAcceptedAt = Date.now();
  const { user, signup, send } = await startSignup(true);
  await user.click(await signup.findByRole('checkbox'));
  await user.click(send);
  await user.click(await signup.findByRole('button', { name: 'Change email' }));
  const agreement = await signup.findByRole('checkbox');
  expect(agreement).not.toBeChecked();
  await user.click(agreement);
  await user.click(signup.getByRole('button', { name: 'Send code' }));
  expect(await screen.findByRole('dialog', { name: 'Check your email' })).toBeVisible();
  expect(receipts).toEqual(['sua_test', 'sua_test_2']);
});

it('retries a lost Terms receipt on the same attempt while the sign-up stays open', async () => {
  const receipts: string[] = [];
  vi.stubGlobal('fetch', async (_input: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json({ termsVersion: 'terms-fixture-2' });
    receipts.push(JSON.parse(String(init.body)).signupId);
    return new Response(null, { status: receipts.length === 1 ? 503 : 204 });
  });
  clerk.signUp.requiredFields.push('legal_accepted');
  clerk.signUp.legalAcceptedAt = Date.now();
  const { user, signup, send } = await startSignup(true);
  await user.click(await signup.findByRole('checkbox'));
  await user.click(send);
  expect(await signup.findByRole('alert')).toBeVisible();
  await user.click(send);
  expect(await screen.findByRole('dialog', { name: 'Check your email' })).toBeVisible();
  expect(receipts).toEqual(['sua_test', 'sua_test']);
});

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

it('requests a fresh code on restarting the same email after dismissal', async () => {
  const { user, signup, send } = await startSignup(false);
  const codes = new Map<string, string>();
  clerk.signUp.verifications.sendEmailCode.mockImplementation(async () => {
    codes.set(clerk.signUp.id, codes.size === 0 ? '123456' : '789012');
    return { error: null };
  });
  clerk.signUp.verifications.verifyEmailCode.mockImplementation(async ({ code }) => {
    if (code !== codes.get(clerk.signUp.id)) {
      return { error: new ClerkAPIResponseError('Incorrect code', {
        status: 400, data: [{ code: 'form_code_incorrect', message: 'Incorrect code' }],
      }) };
    }
    clerk.signUp.verifications.emailAddress.status = 'verified';
    return { error: null };
  });
  await user.click(send);
  await user.click(await signup.findByRole('button', { name: 'Close' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const email = screen.getByLabelText('Email address');
  expect(email).toHaveValue('');
  await user.type(email, 'guest@example.com');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  const input = await screen.findByLabelText('Verification code');
  await user.type(input, '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  expect(await screen.findByRole('alert')).toBeVisible();
  await user.clear(input);
  await user.type(input, '789012');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  expect(await screen.findByRole('dialog', { name: 'Set up your account' })).toBeVisible();
});

it('stops a fresh sign-up if Clerk returns the previous attempt again', async () => {
  const { user, signup, send } = await startSignup(false);
  await user.click(send);
  await user.click(await signup.findByRole('button', { name: 'Change email' }));
  clerk.signUp.create.mockResolvedValueOnce({ error: null });
  await user.click(signup.getByRole('button', { name: 'Send code' }));
  expect(await signup.findByRole('alert')).toBeVisible();
  expect(clerk.signUp.verifications.sendEmailCode).toHaveBeenCalledOnce();
});

it('keeps a replaced sign-up out of account setup even if Clerk reports a verified email', async () => {
  const { user, signup, send } = await startSignup(false);
  await user.click(send);
  await user.type(await signup.findByLabelText('Verification code'), '123456');
  clerk.signUp.verifications.verifyEmailCode.mockImplementationOnce(async () => {
    clerk.signUp.id = 'sua_replacement';
    clerk.signUp.verifications.emailAddress.status = 'verified';
    return { error: null };
  });
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  expect(await signup.findByRole('alert')).toBeVisible();
  expect(signup.queryByLabelText('Username')).toBeNull();
});

it('does not submit the original code against a different sign-up', async () => {
  const { user, signup, send } = await startSignup(false);
  await user.click(send);
  await user.type(await signup.findByLabelText('Verification code'), '123456');
  clerk.signUp.id = 'sua_replacement';
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  expect(await signup.findByRole('alert')).toBeVisible();
  expect(clerk.signUp.verifications.verifyEmailCode).not.toHaveBeenCalled();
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
    method: 'POST', body: JSON.stringify({ signupId: 'sua_test_2', termsVersion: 'terms-fixture-2' }),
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

it('retries only session activation after Clerk saves the password and clears the sign-in', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ nickname: 'East Wind', username: 'east_wind' }));
  const id = 'sia_reset';
  const resetPassword = vi.fn(async () => {
    clerk.recovery.signIn.id = '';
    return { id, status: 'complete', createdSessionId: 'session_one' };
  });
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
  expect(clerk.recovery.setActive).toHaveBeenNthCalledWith(1, { session: 'session_one' });
  expect(clerk.recovery.setActive).toHaveBeenNthCalledWith(2, { session: 'session_one' });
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
