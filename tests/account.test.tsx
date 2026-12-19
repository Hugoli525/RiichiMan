import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { useState } from 'react';
import App from '../src/App';

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('opens Account before Language on mobile and restores focus to the tool header', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-TW']);
  vi.stubGlobal('matchMedia', () => ({
    matches: true, addEventListener: () => {}, removeEventListener: () => {},
  }));
  window.history.replaceState(null, '', '/yaku');
  const user = userEvent.setup();
  render(<App accountAuth={{
    status: 'guest',
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    beginSignup: vi.fn(),
    verifyEmailCode: vi.fn(),
    resendEmailCode: vi.fn(),
    finishSignup: vi.fn(),
    getToken: vi.fn(),
  }} />);

  const account = screen.getByRole('button', { name: '帳號' });
  const language = screen.getByRole('button', { name: '語言' });
  expect(account.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await user.click(account);
  await user.tab();
  await user.tab();
  await user.keyboard('{Enter}');

  const dialog = screen.getByRole('dialog', { name: '建立帳號' });
  expect(within(dialog).getByRole('textbox', { name: '電子郵件' })).toHaveFocus();
  expect(within(dialog).queryByLabelText('使用者名稱')).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: '關閉' }));
  expect(account).toHaveFocus();
  expect(window.location.pathname).toBe('/yaku');
});

it('uses compact navigation where the desktop navigation and Account controls cannot fit', () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: [...query.matchAll(/max-width:\s*(\d+(?:\.\d+)?)px/g)].some((match) => Number(match[1]) >= 580),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  render(<App accountAuth={{
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup: vi.fn(), verifyEmailCode: vi.fn(), resendEmailCode: vi.fn(),
    finishSignup: vi.fn(), getToken: vi.fn(),
  }} />);
  expect(screen.getByRole('button', { name: 'Menu' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Account' })).toBeVisible();
});

it('opens sign-up from the footer inside the Sign in dialog', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const user = userEvent.setup();
  render(<App accountAuth={{
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup: vi.fn(),
    verifyEmailCode: vi.fn(), resendEmailCode: vi.fn(), finishSignup: vi.fn(), getToken: vi.fn(),
  }} />);

  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Sign in' }));
  const signin = within(screen.getByRole('dialog', { name: 'Sign in' }));
  expect(signin.getByText('New to RiichiMan?')).toBeVisible();
  await user.click(signin.getByRole('button', { name: 'Create an account' }));

  const signup = within(screen.getByRole('dialog', { name: 'Create an account' }));
  expect(signup.getByRole('textbox', { name: 'Email address' })).toHaveFocus();
  await user.click(signup.getByRole('button', { name: 'Sign in' }));
  const returned = within(screen.getByRole('dialog', { name: 'Sign in' }));
  expect(returned.getByRole('textbox', { name: 'Username or email' })).toHaveFocus();
  await user.click(returned.getByRole('button', { name: 'Close' }));
  expect(account).toHaveFocus();
});

it('keeps an edited Account dialog open and focused when the header becomes compact', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  const user = userEvent.setup();
  render(<App accountAuth={{
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup: vi.fn(),
    verifyEmailCode: vi.fn(), resendEmailCode: vi.fn(), finishSignup: vi.fn(), getToken: vi.fn(),
  }} />);

  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  await user.type(screen.getByRole('textbox', { name: 'Email address' }), 'draft@example.com');

  act(() => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
  });

  expect(screen.getByRole('button', { name: 'Menu' })).toBeVisible();
  const dialog = within(screen.getByRole('dialog', { name: 'Create an account' }));
  const email = dialog.getByRole('textbox', { name: 'Email address' });
  expect(email).toHaveValue('draft@example.com');
  expect(email).toHaveFocus();
  await user.click(dialog.getByRole('button', { name: 'Close' }));
  expect(screen.getByRole('button', { name: 'Account' })).toHaveFocus();
});

it('shows the submitted email when the address is edited while a code is being sent', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  let finishSending!: () => void;
  const sending = new Promise<void>((resolve) => { finishSending = resolve; });
  const beginSignup = vi.fn().mockReturnValue(sending);
  const user = userEvent.setup();
  render(<App accountAuth={{
    status: 'guest', signInWithPassword: vi.fn(), signOut: vi.fn(), beginSignup,
    verifyEmailCode: vi.fn(), resendEmailCode: vi.fn(), finishSignup: vi.fn(), getToken: vi.fn(),
  }} />);

  await user.click(screen.getByRole('button', { name: 'Account' }));
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const email = screen.getByRole('textbox', { name: 'Email address' });
  await user.type(email, 'submitted@example.com');
  await user.click(screen.getByRole('button', { name: 'Send code' }));
  expect(beginSignup).toHaveBeenCalledWith('submitted@example.com');
  fireEvent.change(email, { target: { value: 'edited@example.com' } });

  finishSending();

  const dialog = within(await screen.findByRole('dialog', { name: 'Check your email' }));
  expect(dialog.getByRole('textbox', { name: 'Verification code' }))
    .toHaveAccessibleDescription(/^Enter the code sent to submitted@example\.com\s*\.$/);
});

it('verifies the current email first, keeps the drafts on a Username collision, and returns to the same hand', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const beginSignup = vi.fn().mockResolvedValue(undefined);
  const verifyEmailCode = vi.fn().mockResolvedValue(undefined);
  const resendEmailCode = vi.fn().mockResolvedValue(undefined);
  const finishSignup = vi.fn()
    .mockRejectedValueOnce(new Error('passwordCompromised'))
    .mockRejectedValueOnce(new Error('usernameTaken'))
    .mockRejectedValueOnce(new Error('Clerk temporarily unavailable'))
    .mockResolvedValue({ subject: 'user_riichi', token: 'account-session' });
  const getToken = vi.fn().mockResolvedValue(null);
  const profileRequest = vi.fn(async (_url: string, request: RequestInit) => {
    const body = JSON.parse(String(request.body));
    return Response.json({ nickname: body.nickname, username: '1234' }, { status: 201 });
  });
  vi.stubGlobal('fetch', profileRequest);
  const user = userEvent.setup();
  function TestApp() {
    const [subject, setSubject] = useState<string>();
    return <App accountAuth={{
      status: subject ? 'signedIn' : 'guest',
      subject,
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      beginSignup,
      verifyEmailCode,
      resendEmailCode,
      async finishSignup(username, password) {
        const result = await finishSignup(username, password);
        setSubject(result.subject);
        return result;
      },
      getToken,
    }} />;
  }
  render(<TestApp />);

  fireEvent.click(screen.getByRole('button', { name: 'Add 1 Man to the hand area. Drag to place.' }));
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(screen.getByRole('button', { name: 'Create an account' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Create an account' }));

  await user.type(dialog.getByLabelText('Email address'), 'old@example.com');
  await user.click(dialog.getByRole('button', { name: 'Send code' }));
  await user.click(dialog.getByRole('button', { name: 'Resend code' }));
  expect(resendEmailCode).toHaveBeenCalledOnce();
  await user.click(dialog.getByRole('button', { name: 'Change email' }));
  await user.clear(dialog.getByLabelText('Email address'));
  await user.type(dialog.getByLabelText('Email address'), 'new@example.com');
  await user.click(dialog.getByRole('button', { name: 'Send code' }));
  expect(beginSignup.mock.calls).toEqual([['old@example.com'], ['new@example.com']]);
  expect(dialog.queryByLabelText('Username')).toBeNull();
  await user.type(dialog.getByLabelText('Verification code'), '424242');
  await user.click(dialog.getByRole('button', { name: 'Verify code' }));
  expect(verifyEmailCode).toHaveBeenCalledWith('424242');

  const username = dialog.getByLabelText('Username');
  const nickname = dialog.getByLabelText('Nickname (optional)');
  const password = dialog.getByLabelText('Password');
  const create = dialog.getByRole('button', { name: 'Create account' });
  expect(username).toHaveAccessibleDescription('4–32 English letters, digits, - or _. 0 characters');
  expect(username).toHaveAttribute('aria-invalid', 'false');
  expect(password).toHaveAccessibleDescription('At least 15 characters. 0 characters');
  expect(password).toHaveAttribute('aria-invalid', 'false');
  await user.type(username, 'Taken_Name');
  expect(username).toHaveAccessibleDescription('4–32 English letters, digits, - or _. 10 characters');
  await user.type(nickname, '  ');
  expect(nickname).toHaveAccessibleDescription('Leave blank to use your Username as typed. 0 characters');
  expect(nickname).toBeValid();
  await user.type(nickname, '東é👩‍👩‍👧‍👦  ');
  expect(dialog.getByText('3 characters')).toBeVisible();

  await user.type(password, 'abcdEFGhijKLM🀇');
  expect(password).toHaveAccessibleDescription('At least 15 characters. 14 characters');
  expect(password).toBeInvalid();
  expect(dialog.queryByRole('alert')).toBeNull();
  await user.click(create);
  expect(dialog.getByRole('alert')).toHaveTextContent('At least 15 characters.');
  expect(finishSignup).not.toHaveBeenCalled();

  await user.type(password, '!');
  expect(password).toHaveAccessibleDescription('At least 15 characters. 15 characters');
  expect(password).toBeValid();
  await user.click(create);
  expect(await dialog.findByRole('alert')).toHaveTextContent('This password appeared in a data breach. Choose a different password.');
  expect(password).toBeInvalid();
  expect(password).toHaveFocus();
  expect(finishSignup).toHaveBeenCalledWith('taken_name', 'abcdEFGhijKLM🀇!');

  await user.clear(password);
  await user.type(password, 'example-password-1');
  await user.click(create);
  expect(await dialog.findByText('That Username is taken. Choose another.')).toBeVisible();
  expect(dialog.getByLabelText('Nickname (optional)')).toHaveValue('  東é👩‍👩‍👧‍👦  ');
  expect(dialog.getByLabelText('Password')).toHaveValue('example-password-1');
  expect(finishSignup).toHaveBeenCalledWith('taken_name', 'example-password-1');

  await user.clear(dialog.getByLabelText('Username'));
  await user.type(dialog.getByLabelText('Username'), '1234');
  await user.click(dialog.getByRole('button', { name: 'Create account' }));
  expect(await dialog.findByRole('alert')).toHaveTextContent('We couldn’t create your account. Please try again.');
  expect(dialog.getByLabelText('Password')).toHaveValue('example-password-1');
  await user.click(dialog.getByRole('button', { name: 'Create account' }));

  const profile = within(await screen.findByRole('region', { name: 'Account' }));
  expect(profile.getByText('Nickname')).toBeVisible();
  expect(profile.getByText('東é👩‍👩‍👧‍👦')).toBeVisible();
  expect(profile.getByText('Username')).toBeVisible();
  expect(profile.getByText('1234')).toBeVisible();
  expect(account).toHaveFocus();
  expect(await screen.findByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});
