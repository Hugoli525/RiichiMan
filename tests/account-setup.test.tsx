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

it('keeps the hand after a failed write and retries the original default Nickname from Account after reload', async () => {
  const user = userEvent.setup();
  const verifyEmailCode = vi.fn().mockResolvedValue(undefined);
  const finishSignup = vi.fn().mockResolvedValue({ subject: 'user_east', token: 'east-token' });
  let interrupt = true;
  vi.stubGlobal('fetch', async (_url: string, request: RequestInit) => {
    if (new Headers(request.headers).get('Authorization') !== 'Bearer east-token') {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (request.method !== 'POST') return Response.json({ error: 'profileMissing' }, { status: 404 });
    if (interrupt) {
      interrupt = false;
      return Response.json({ error: 'accountUnavailable' }, { status: 503 });
    }
    const { nickname } = JSON.parse(String(request.body));
    return Response.json({ nickname, username: 'east-wind' }, { status: 201 });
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
  await user.click(signup.getByRole('button', { name: 'Send verification code' }));
  await user.type(signup.getByLabelText('Verification code'), '424242');
  await user.click(signup.getByRole('button', { name: 'Verify email' }));
  await user.type(signup.getByLabelText('Username'), 'East-WIND');
  await user.type(signup.getByLabelText('Password'), 'example-password-1');
  await user.click(signup.getByRole('button', { name: 'Create account' }));

  expect(await signup.findByRole('alert')).toHaveTextContent('We couldn’t finish setting up your Account.');
  expect(signup.getByRole('button', { name: 'Retry setup' })).toBeEnabled();
  await user.click(signup.getByRole('button', { name: 'Return to the tool' }));
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();

  initialView.unmount();
  render(<TestApp alreadySignedIn />);
  await user.click(screen.getByRole('button', { name: 'Account' }));
  const panel = within(screen.getByRole('region', { name: 'Account' }));
  await user.click(await panel.findByRole('button', { name: 'Retry setup' }));
  const resume = within(screen.getByRole('dialog', { name: 'Finish setting up your Account' }));
  await user.click(resume.getByRole('button', { name: 'Retry setup' }));

  expect(await panel.findByText('East-WIND')).toBeVisible();
  expect(panel.getByText('east-wind')).toBeVisible();
  expect(finishSignup).toHaveBeenCalledExactlyOnceWith('east-wind', 'example-password-1');
  expect(verifyEmailCode).toHaveBeenCalledOnce();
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
      async signInWithPassword() { setSubject('user_south'); },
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

  const resume = within(await screen.findByRole('dialog', { name: 'Finish setting up your Account' }));
  const nickname = resume.getByRole('textbox', { name: 'Nickname' });
  expect(nickname).toHaveFocus();
  await user.type(nickname, '　');
  await user.click(resume.getByRole('button', { name: 'Finish setup' }));
  expect(nickname).toBeInvalid();
  await user.clear(nickname);
  await user.type(nickname, '  South WIND  ');
  await user.click(resume.getByRole('button', { name: 'Finish setup' }));

  const panel = within(await screen.findByRole('region', { name: 'Account' }));
  expect(panel.getByText('South WIND')).toBeVisible();
  expect(panel.getByText('south-wind')).toBeVisible();
  expect(verifyEmailCode).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});

