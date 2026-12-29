import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import App from '../src/App';
import type { AccountAuth } from '../src/features/accounts/account-client';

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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function signUpWithInterruptedProfileResponse(mode: 'failed' | 'committed' | 'unavailable') {
  const user = userEvent.setup();
  const verifyEmailCode = vi.fn().mockResolvedValue(undefined);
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
    const auth: AccountAuth = {
      status: subject ? 'signedIn' : 'guest',
      subject,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      beginSignup: vi.fn().mockResolvedValue(undefined),
      verifyEmailCode,
      resendEmailCode: vi.fn(),
      async finishSignup(username, password) {
        const session = await finishSignup(username, password);
        setSubject(session.subject);
        return session;
      },
      getToken,
    };
    return <App accountAuth={auth} />;
  }
  const initialView = render(<TestApp />);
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
  await user.click(await panel.findByRole('button', { name: 'Retry setup' }));
  const resume = within(screen.getByRole('dialog', { name: 'Finish setting up your account' }));
  await user.click(resume.getByRole('button', { name: 'Retry setup' }));

  expect(await panel.findByText('East-WIND')).toBeVisible();
  expect(panel.getByText('east-wind')).toBeVisible();
  expect(finishSignup).toHaveBeenCalledExactlyOnceWith('east-wind', 'example-password-1');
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
  await user.click(panel.getByRole('button', { name: 'Retry setup' }));
  const resume = within(screen.getByRole('dialog', { name: 'Finish setting up your account' }));
  await user.click(resume.getByRole('button', { name: 'Retry setup' }));

  expect(await panel.findByText('East-WIND')).toBeVisible();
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
