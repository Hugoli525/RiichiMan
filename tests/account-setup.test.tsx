import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import App from '../src/App';
import type { AccountAuth } from '../src/features/accounts/account-client';
import { visit } from './account-helpers';

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

beforeEach(() => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
  });
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

it('blocks a replacement sign-up after leaving a pending code request and settles silently', async () => {
  const sending = deferred<void>();
  const auth: AccountAuth = {
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(),
    beginSignup: () => sending.promise, verifyEmailCode: vi.fn(), resendEmailCode: vi.fn(),
    finishSignup: vi.fn(), getToken: vi.fn(),
  };
  const user = userEvent.setup();
  render(<App accountAuth={auth} />);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  await user.type(screen.getByLabelText('Email address'), 'east@example.com');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  visit('/yaku');
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Sending verification code…');
  expect(panel.queryByRole('button')).toBeNull();
  await user.click(account);
  await act(async () => sending.resolve());
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('We couldn’t send a verification code. Please try again.')).toBeNull();
  await user.click(account);
  await user.click(panel.getByRole('button', { name: 'Create an account' }));
  expect(screen.getByLabelText('Email address')).toHaveValue('');
});

it('keeps a late verification failure silent and shows localized progress while it settles', async () => {
  const checking = deferred<void>();
  const auth: AccountAuth = {
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup: vi.fn(),
    async verifyEmailCode() {
      await checking.promise;
      throw new Error('verificationInvalid');
    },
    resendEmailCode: vi.fn(), finishSignup: vi.fn(), getToken: vi.fn(),
  };
  const user = userEvent.setup();
  render(<App accountAuth={auth} />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  await user.type(screen.getByLabelText('Email address'), 'east@example.com');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  await user.type(screen.getByLabelText('Verification code'), '123456');
  await user.click(screen.getByRole('button', { name: 'Verify code' }));
  visit('/yaku');
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  await user.click(screen.getByRole('button', { name: '帳號' }));
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在驗證代碼…');
  expect(panel.queryByRole('button')).toBeNull();
  await act(async () => checking.resolve());
  expect(panel.getByRole('button', { name: '建立帳號' })).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('keeps the open verification form across an inbox visit and leaves a pending resend silently', async () => {
  const resending = deferred<void>();
  const auth: AccountAuth = {
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup: vi.fn(),
    verifyEmailCode: vi.fn(), resendEmailCode: () => resending.promise, finishSignup: vi.fn(), getToken: vi.fn(),
  };
  const user = userEvent.setup();
  render(<App accountAuth={auth} />);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  await user.type(screen.getByLabelText('Email address'), 'east@example.com');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  await user.type(screen.getByLabelText('Verification code'), '123456');
  fireEvent.blur(window);
  fireEvent.focus(window);
  expect(screen.getByLabelText('Verification code')).toHaveValue('123456');
  await user.click(screen.getByRole('button', { name: 'Resend code' }));
  visit('/yaku');
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  expect(panel.getByRole('status')).toHaveTextContent('Resending verification code…');
  await user.click(account);
  await act(async () => resending.resolve());
  expect(account).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByText('Verification code resent.')).toBeNull();
});

async function submitSignup(initialView: ReturnType<typeof render>) {
  const user = userEvent.setup();
  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const signup = within(screen.getByRole('dialog', { name: 'Create an account' }));
  await user.type(signup.getByLabelText('Email address'), 'east@example.com');
  await user.click(signup.getByRole('button', { name: 'Send code' }));
  await user.type(signup.getByLabelText('Verification code'), '424242');
  await user.click(signup.getByRole('button', { name: 'Verify code' }));
  await user.type(signup.getByLabelText('Username'), 'East-WIND');
  await user.type(signup.getByLabelText('Password'), 'example-password-1');
  await user.click(signup.getByRole('button', { name: 'Create account' }));
  return { user, initialView, signup };
}

async function startBackgroundSignup() {
  const signup = deferred<Error | undefined>();
  const profile = deferred<Response>();
  const auth: AccountAuth = {
    status: 'guest',
    signInWithPassword: vi.fn(), signOut: vi.fn(),
    beginSignup: vi.fn(), resendEmailCode: vi.fn(),
    async verifyEmailCode() {
      auth.verifiedSignupId = 'sua_test';
      return auth.verifiedSignupId;
    },
    async finishSignup(_username, _password, expectSession) {
      const error = await signup.promise;
      if (error) throw error;
      auth.verifiedSignupId = undefined;
      expectSession('session_east');
      return { subject: 'user_east', token: 'east-token' };
    },
    getToken: async () => 'east-token',
  };
  vi.stubGlobal('fetch', () => profile.promise);
  const { user, initialView } = await submitSignup(render(<App accountAuth={auth} />));
  visit('/yaku');
  expect(screen.getByRole('main')).toHaveFocus();
  return { user, initialView, profile, auth, signup };
}

it('reports a rejected Username after leaving the signup dialog', async () => {
  const { signup } = await startBackgroundSignup();
  await act(async () => signup.resolve(new Error('usernameTaken')));
  expect(screen.getByText('That Username is taken. Choose another.')).toBeVisible();
  expect(screen.getByRole('main')).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
});

async function startBackgroundProfileSave() {
  const { user, initialView, profile, auth, signup } = await startBackgroundSignup();
  await act(async () => signup.resolve(undefined));
  initialView.rerender(<App accountAuth={{ ...auth, status: 'signedIn', subject: 'user_east', sessionId: 'session_east' }} />);
  expect(screen.queryByText('Your account is ready.')).toBeNull();
  return { user, initialView, profile, auth };
}

it('finishes signup on the destination only after the profile is confirmed', async () => {
  const { profile } = await startBackgroundProfileSave();
  await act(async () => profile.resolve(Response.json({ username: 'east-wind', nickname: 'East-WIND' })));
  expect(screen.getByText('Your account is ready.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('main')).toHaveFocus();
});

it('ignores a previous player’s profile response after a different Account becomes active', async () => {
  const { user, initialView, profile, auth } = await startBackgroundProfileSave();
  vi.stubGlobal('fetch', async () => Response.json({ username: 'south-wind', nickname: 'South' }));
  initialView.rerender(<App accountAuth={{ ...auth, status: 'signedIn', subject: 'user_south',
    sessionId: 'session_south', getToken: async () => 'south-token' }} />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  expect(await screen.findByText('South')).toBeVisible();
  await act(async () => profile.resolve(Response.json({ username: 'east-wind', nickname: 'East-WIND' })));
  expect(screen.queryByText('Your account is ready.')).toBeNull();
  expect(screen.queryByText('East-WIND')).toBeNull();
  expect(screen.getByText('South')).toBeVisible();
});

it('reports a failed save in Traditional Chinese and keeps the draft through sign-out', async () => {
  const { user, initialView, profile, auth } = await startBackgroundProfileSave();
  await user.click(screen.getByRole('button', { name: 'Language' }));
  await user.click(screen.getByRole('button', { name: '繁體中文' }));
  const account = screen.getByRole('button', { name: '帳號' });
  await user.click(account);
  const panel = within(screen.getByRole('region', { name: '帳號' }));
  expect(panel.getByRole('status')).toHaveTextContent('正在儲存帳號資料…');
  expect(panel.queryByRole('button')).toBeNull();
  vi.stubGlobal('fetch', async () => Response.json({ error: 'accountUnavailable' }, { status: 503 }));
  await act(async () => profile.resolve(Response.json({ error: 'accountUnavailable' }, { status: 503 })));
  expect(screen.getByText('你的電子郵件已驗證，但暫時無法儲存帳號資料。')).toBeVisible();
  expect(account).toHaveFocus();
  expect(await panel.findByRole('button', { name: '重試設定' })).toBeVisible();
  expect(account).toHaveAccessibleDescription('尚未完成帳號設定。');
  await user.click(panel.getByRole('button', { name: '登出' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '登出' }));
  initialView.rerender(<App accountAuth={auth} />);
  expect(await panel.findByRole('button', { name: '登入' })).toBeVisible();
  expect(account).not.toHaveAccessibleDescription();

  initialView.rerender(<App accountAuth={{ ...auth, status: 'signedIn', subject: 'user_south' }} />);
  await user.click(account);
  expect(await panel.findByText('暫時無法載入你的帳號資料。')).toBeVisible();
  expect(panel.queryByRole('button', { name: '重試設定' })).toBeNull();
  expect(account).not.toHaveAccessibleDescription();

  initialView.rerender(<App accountAuth={{ ...auth, status: 'signedIn', subject: 'user_east' }} />);
  await user.click(account);
  expect(await panel.findByRole('button', { name: '重試設定' })).toBeVisible();
});

async function signUpWithInterruptedProfileResponse(mode: 'failed' | 'committed' | 'unavailable') {
  const verifyEmailCode = vi.fn().mockResolvedValue('sua_test');
  const finishSignup = vi.fn().mockResolvedValue({ subject: 'user_east', token: 'east-token' });
  let interrupt = true;
  let savedProfile: { nickname: string; username: string } | undefined;
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    if (new Headers(request.headers).get('Authorization') !== 'Bearer east-token') {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (request.method !== 'POST') {
      if (mode === 'unavailable' && !savedProfile) {
        return Response.json({ error: 'accountUnavailable' }, { status: 503 });
      }
      return savedProfile ? Response.json(savedProfile) : Response.json({ error: 'profileMissing' }, { status: 404 });
    }
    const { nickname } = JSON.parse(String(request.body));
    if (interrupt) {
      interrupt = false;
      if (mode === 'committed') {
        savedProfile = { nickname, username: 'east-wind' };
        throw new TypeError('Failed to fetch');
      }
      return Response.json({ error: 'accountUnavailable' }, { status: 503 });
    }
    savedProfile = { nickname, username: 'east-wind' };
    return Response.json(savedProfile, { status: 201 });
  });

  const getToken = async () => 'east-token';
  function TestApp({ alreadySignedIn = false }: { alreadySignedIn?: boolean }) {
    const [subject, setSubject] = useState(alreadySignedIn ? 'user_east' : undefined);
    const [verifiedSignupId, setVerifiedSignupId] = useState<string>();
    const auth: AccountAuth = {
      status: subject ? 'signedIn' : 'guest',
      subject,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      beginSignup: vi.fn().mockResolvedValue(undefined),
      verifiedSignupId,
      async verifyEmailCode(code) {
        const id = await verifyEmailCode(code);
        setVerifiedSignupId(id);
        return id;
      },
      resendEmailCode: vi.fn(),
      async finishSignup(username, password, expectSession, signupId) {
        const session = await finishSignup(username, password, signupId);
        expectSession(session.subject);
        setSubject(session.subject);
        return session;
      },
      getToken,
    };
    return <App accountAuth={auth} />;
  }
  const { user, initialView, signup } = await submitSignup(render(<TestApp />));

  expect(await signup.findByRole('alert')).toHaveTextContent('Your email is verified. We couldn’t save your account details.');
  expect(signup.getByRole('button', { name: 'Retry setup' })).toBeEnabled();
  await user.click(signup.getByRole('button', { name: 'Back to calculator' }));
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();

  initialView.unmount();
  render(<TestApp alreadySignedIn />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  return { user, panel: within(screen.getByRole('region', { name: 'Account' })), finishSignup, verifyEmailCode };
}

it('keeps the hand after a failed write and retries the original default Nickname from Account after reload', async () => {
  const { user, panel, finishSignup, verifyEmailCode } = await signUpWithInterruptedProfileResponse('failed');
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(await panel.findByRole('button', { name: 'Retry setup' }));
  expect(account).toHaveAccessibleDescription('Account setup is incomplete.');
  const resume = within(screen.getByRole('dialog', { name: 'Finish setting up your account' }));
  await user.click(resume.getByRole('button', { name: 'Retry setup' }));

  expect(await panel.findByText('East-WIND')).toBeVisible();
  expect(panel.getByText('east-wind')).toBeVisible();
  expect(account).not.toHaveAccessibleDescription();
  expect(finishSignup).toHaveBeenCalledExactlyOnceWith('east-wind', 'example-password-1', 'sua_test');
  expect(verifyEmailCode).toHaveBeenCalledOnce();
});


it('opens the completed Account after a successful profile write loses its response', async () => {
  const { panel } = await signUpWithInterruptedProfileResponse('committed');

  expect(await panel.findByText('East-WIND')).toBeVisible();
  expect(panel.getByText('east-wind')).toBeVisible();
  expect(panel.getByRole('button', { name: 'Account settings' })).toBeVisible();
});


it('offers the saved setup draft when the profile lookup is unavailable', async () => {
  const { user, panel } = await signUpWithInterruptedProfileResponse('unavailable');

  expect(await panel.findByText('Your Account profile is unavailable.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAccessibleDescription('Account setup is incomplete.');
  await user.click(panel.getByRole('button', { name: 'Retry setup' }));
  const resume = within(screen.getByRole('dialog', { name: 'Finish setting up your account' }));
  const response = deferred<Response>();
  vi.stubGlobal('fetch', () => response.promise);
  await user.click(resume.getByRole('button', { name: 'Retry setup' }));
  visit('/yaku');
  expect(screen.getByRole('main')).toHaveFocus();
  await act(async () => response.resolve(Response.json({ username: 'east-wind', nickname: 'East-WIND' })));
  expect(screen.getByText('Your account is ready.')).toBeVisible();
  expect(screen.getByRole('main')).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Account' })).toHaveAttribute('aria-expanded', 'false');
});

it('asks for a Nickname after sign-in if the profile and draft are missing', async () => {
  const user = userEvent.setup();
  const verifyEmailCode = vi.fn();
  const getToken = async () => 'south-token';
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    if (new Headers(request.headers).get('Authorization') !== 'Bearer south-token') {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (request.method !== 'POST') return Response.json({ error: 'profileMissing' }, { status: 404 });
    const { nickname } = JSON.parse(String(request.body));
    return Response.json({ nickname, username: 'south-wind' }, { status: 201 });
  });
  function TestApp() {
    const [subject, setSubject] = useState<string>();
    return <App accountAuth={{
      status: subject ? 'signedIn' : 'guest',
      subject,
      async signInWithPassword(_identifier, _password, expectSession) {
        expectSession('user_south');
        setSubject('user_south');
      },
      signOut: vi.fn(),
      beginSignup: vi.fn(),
      verifyEmailCode,
      resendEmailCode: vi.fn(),
      finishSignup: vi.fn(),
      getToken,
    }} />;
  }
  render(<TestApp />);

  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const signIn = within(screen.getByRole('dialog', { name: 'Sign in' }));
  await user.type(signIn.getByLabelText('Username or email'), 'south-wind');
  await user.type(signIn.getByLabelText('Password'), 'example-password-1');
  await user.click(signIn.getByRole('button', { name: 'Sign in' }));

  const resume = within(await screen.findByRole('dialog', { name: 'Finish setting up your account' }));
  const nickname = resume.getByRole('textbox', { name: 'Nickname' });
  expect(nickname).toHaveFocus();
  expect(nickname).toHaveAccessibleDescription('1–32 characters. Any writing system. 0 characters');
  expect(nickname).toHaveAttribute('aria-invalid', 'false');
  await user.type(nickname, '　');
  expect(nickname).toHaveAttribute('aria-invalid', 'true');
  expect(resume.queryByRole('alert')).toBeNull();
  await user.click(resume.getByRole('button', { name: 'Finish setup' }));
  expect(nickname).toBeInvalid();
  await user.clear(nickname);
  await user.type(nickname, '  South WIND  ');
  expect(nickname).toHaveAccessibleDescription('1–32 characters. Any writing system. 10 characters');
  expect(nickname).toBeValid();
  await user.click(resume.getByRole('button', { name: 'Finish setup' }));

  const panel = within(await screen.findByRole('region', { name: 'Account' }));
  expect(panel.getByText('South WIND')).toBeVisible();
  expect(panel.getByText('south-wind')).toBeVisible();
  expect(verifyEmailCode).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});
