import { fireEvent, render, screen, within } from '@testing-library/react';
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

it('verifies the current email first, keeps the drafts on a Username collision, and returns to the same hand', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const beginSignup = vi.fn().mockResolvedValue(undefined);
  const verifyEmailCode = vi.fn().mockResolvedValue(undefined);
  const resendEmailCode = vi.fn().mockResolvedValue(undefined);
  const finishSignup = vi.fn()
    .mockRejectedValueOnce(new Error('usernameTaken'))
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
  await user.click(dialog.getByRole('button', { name: 'Send verification code' }));
  await user.click(dialog.getByRole('button', { name: 'Resend code' }));
  expect(resendEmailCode).toHaveBeenCalledOnce();
  await user.click(dialog.getByRole('button', { name: 'Change email' }));
  await user.clear(dialog.getByLabelText('Email address'));
  await user.type(dialog.getByLabelText('Email address'), 'new@example.com');
  await user.click(dialog.getByRole('button', { name: 'Send verification code' }));
  expect(beginSignup.mock.calls).toEqual([['old@example.com'], ['new@example.com']]);
  expect(dialog.queryByLabelText('Username')).toBeNull();
  await user.type(dialog.getByLabelText('Verification code'), '424242');
  await user.click(dialog.getByRole('button', { name: 'Verify email' }));
  expect(verifyEmailCode).toHaveBeenCalledWith('424242');

  await user.type(dialog.getByLabelText('Username'), 'Taken_Name');
  await user.type(dialog.getByLabelText('Nickname'), '  東é👩‍👩‍👧‍👦  ');
  expect(dialog.getByText('3 / 32 characters')).toBeVisible();
  await user.type(dialog.getByLabelText('Password'), 'example-password-1');
  await user.click(dialog.getByRole('button', { name: 'Create account' }));
  expect(await dialog.findByText('This Username is already taken.')).toBeVisible();
  expect(dialog.getByLabelText('Nickname')).toHaveValue('  東é👩‍👩‍👧‍👦  ');
  expect(dialog.getByLabelText('Password')).toHaveValue('example-password-1');
  expect(finishSignup).toHaveBeenCalledWith('taken_name', 'example-password-1');

  await user.clear(dialog.getByLabelText('Username'));
  await user.type(dialog.getByLabelText('Username'), '1234');
  await user.click(dialog.getByRole('button', { name: 'Create account' }));

  const profile = within(await screen.findByRole('region', { name: 'Account' }));
  expect(profile.getByText('Nickname')).toBeVisible();
  expect(profile.getByText('東é👩‍👩‍👧‍👦')).toBeVisible();
  expect(profile.getByText('Username')).toBeVisible();
  expect(profile.getByText('1234')).toBeVisible();
  expect(account).toHaveFocus();
  expect(await screen.findByRole('button', { name: 'Remove 1 Man from concealed hand' })).toBeVisible();
});
