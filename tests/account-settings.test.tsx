import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../src/App';

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openSettings(changePassword = vi.fn()) {
  const user = userEvent.setup();
  const auth = {
    status: 'signedIn' as const,
    subject: 'user_player',
    beginSignup: vi.fn(),
    verifyEmailCode: vi.fn(),
    resendEmailCode: vi.fn(),
    finishSignup: vi.fn(),
    getToken: vi.fn().mockResolvedValue('account-session'),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    changePassword,
  };
  render(<App accountAuth={auth} />);
  const account = screen.getByRole('button', { name: 'Account' });
  await user.click(account);
  await user.click(await screen.findByRole('button', { name: 'Account settings' }));
  const dialog = screen.getByRole('dialog', { name: 'Account settings' });
  return { user, account, dialog, settings: within(dialog) };
}

it('opens Change password in Account settings, reveals the fields independently, and keeps profile drafts on Back', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ nickname: '東風', username: 'eastwind' })));
  const { user, dialog, settings } = await openSettings();
  await user.clear(settings.getByRole('textbox', { name: 'Username' }));
  await user.type(settings.getByRole('textbox', { name: 'Username' }), 'draft-name');
  await user.clear(settings.getByRole('textbox', { name: 'Nickname' }));
  await user.type(settings.getByRole('textbox', { name: 'Nickname' }), 'Draft nickname');
  await user.click(settings.getByRole('button', { name: 'Change password' }));

  expect(screen.getByRole('dialog', { name: 'Change password' })).toBe(dialog);
  const current = settings.getByLabelText('Current password');
  const replacement = settings.getByLabelText('New password');
  expect(current).toHaveFocus();
  expect(current).toHaveAttribute('type', 'password');
  expect(current).toHaveAttribute('autocomplete', 'current-password');
  expect(replacement).toHaveAttribute('autocomplete', 'new-password');
  expect(current).not.toHaveAccessibleDescription(/15 characters/);
  expect(replacement).toHaveAccessibleDescription('At least 15 characters. 0 characters');
  expect(settings.getByText('You’ll stay signed in on this browser. Your other sessions will be signed out.')).toBeVisible();

  await user.type(current, 'old');
  await user.click(settings.getByRole('button', { name: 'Show current password' }));
  expect(current).toHaveAttribute('type', 'text');
  expect(current).toHaveValue('old');
  expect(replacement).toHaveAttribute('type', 'password');
  await user.click(settings.getByRole('button', { name: 'Show new password' }));
  expect(replacement).toHaveAttribute('type', 'text');
  await user.click(settings.getByRole('button', { name: 'Hide current password' }));
  expect(current).toHaveAttribute('type', 'password');
  expect(replacement).toHaveAttribute('type', 'text');

  await user.click(settings.getByRole('button', { name: 'Back' }));
  const change = settings.getByRole('button', { name: 'Change password' });
  expect(change).toHaveFocus();
  expect(settings.getByRole('textbox', { name: 'Username' })).toHaveValue('draft-name');
  expect(settings.getByRole('textbox', { name: 'Nickname' })).toHaveValue('Draft nickname');
  await user.click(change);
  expect(settings.getByLabelText('Current password')).toHaveValue('');
  expect(settings.getByLabelText('New password')).toHaveAttribute('type', 'password');
});

it('remasks both fields, rejects the wrong password, and lets the player retry without saving profile drafts', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const fetchProfile = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ nickname: '東風', username: 'eastwind' }));
  vi.stubGlobal('fetch', fetchProfile);
  const changePassword = vi.fn().mockRejectedValueOnce(new Error('currentPasswordIncorrect')).mockResolvedValue('changed');
  const { user, settings } = await openSettings(changePassword);
  fireEvent.change(settings.getByRole('textbox', { name: 'Nickname' }), { target: { value: 'Draft nickname' } });
  await user.click(settings.getByRole('button', { name: 'Change password' }));
  const current = settings.getByLabelText('Current password');
  const replacement = settings.getByLabelText('New password');
  const update = settings.getByRole('button', { name: 'Update password' });
  const successStatus = settings.getByRole('status');
  expect(successStatus).toBeEmptyDOMElement();
  await user.type(current, 'wrong');
  await user.type(replacement, '1234567890123😀');
  await user.click(update);
  expect(changePassword).not.toHaveBeenCalled();
  expect(replacement).toHaveFocus();
  expect(replacement).toHaveAccessibleDescription(/At least 15 characters\. 14 characters/);

  await user.type(replacement, '字');
  expect(replacement).toHaveAccessibleDescription('At least 15 characters. 15 characters');
  await user.click(settings.getByRole('button', { name: 'Show current password' }));
  await user.click(settings.getByRole('button', { name: 'Show new password' }));
  await user.click(update);
  expect(current).toHaveAttribute('type', 'password');
  expect(replacement).toHaveAttribute('type', 'password');
  expect(await settings.findByRole('alert')).toHaveTextContent('Your current password is incorrect. Try again.');
  expect(current).toHaveAccessibleDescription('Your current password is incorrect. Try again.');
  expect(current).toHaveFocus();
  expect(settings.queryByText('Password changed.')).toBeNull();
  expect(replacement).toHaveValue('1234567890123😀字');

  await user.clear(current);
  await user.type(current, 'old');
  await user.click(update);
  expect(changePassword).toHaveBeenLastCalledWith('old', '1234567890123😀字', expect.anything());
  expect(await settings.findByText('Password changed.')).toBe(successStatus);
  expect(successStatus).toBeVisible();
  const change = settings.getByRole('button', { name: 'Change password' });
  expect(change).toHaveFocus();
  expect(settings.getByRole('textbox', { name: 'Nickname' })).toHaveValue('Draft nickname');
  expect(fetchProfile.mock.calls.every(([, init]) => init?.method !== 'PATCH')).toBe(true);
  await user.click(change);
  expect(settings.getByLabelText('Current password')).toHaveValue('');
  expect(settings.getByLabelText('New password')).toHaveValue('');
});

it('edits a Nickname from Account settings and shows the confirmed profile in the popover', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return Response.json({ nickname: '白龍', username: 'eastwind' });
    return Response.json({ nickname: '東風', username: 'eastwind' });
  }));
  const { user, account, dialog, settings } = await openSettings();
  const nickname = settings.getByRole('textbox', { name: 'Nickname' });
  expect(nickname).toHaveValue('東風');
  expect(settings.getByRole('textbox', { name: 'Username' })).toHaveFocus();

  fireEvent.change(nickname, { target: { value: '  白龍  ' } });
  await user.click(settings.getByRole('button', { name: 'Save changes' }));
  expect((await settings.findByText('Nickname updated.')).closest('[role="status"]')).toBeVisible();
  expect(nickname).toHaveValue('白龍');
  expect(dialog).toBeVisible();

  await user.click(settings.getByRole('button', { name: 'Close' }));
  expect(account).toHaveFocus();
  await user.click(account);
  const profile = within(screen.getByRole('region', { name: 'Account' }));
  expect(profile.getByText('白龍')).toBeVisible();
  expect(profile.getByText('eastwind')).toBeVisible();
  expect(profile.queryByText('東風')).toBeNull();
});

it('saves only the edited Username and displays the confirmed name in Account settings', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const fetchProfile = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return Response.json({ nickname: '東風', username: 'new-wind' });
    return Response.json({ nickname: '東風', username: 'eastwind' });
  });
  vi.stubGlobal('fetch', fetchProfile);
  const { user, dialog, settings } = await openSettings();
  const username = settings.getByRole('textbox', { name: 'Username' });
  expect(username).toHaveValue('eastwind');
  fireEvent.change(username, { target: { value: 'New-Wind' } });
  await user.click(settings.getByRole('button', { name: 'Save changes' }));
  expect((await settings.findByText('Username updated.')).closest('[role="status"]')).toBeVisible();
  expect(username).toHaveValue('new-wind');
  expect(settings.getByRole('textbox', { name: 'Nickname' })).toHaveValue('東風');
  expect(dialog).toBeVisible();
  const save = fetchProfile.mock.calls.find(([, request]) => request?.method === 'PATCH')?.[1];
  expect(JSON.parse(String(save?.body))).toEqual({ username: 'new-wind' });
});

it('shows the typed Username count and distinguishes length from format at both boundaries', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return Response.json({ nickname: '東風', ...JSON.parse(String(init.body)) });
    return Response.json({ nickname: '東風', username: 'eastwind' });
  }));
  const { user, settings } = await openSettings();
  const username = settings.getByRole('textbox', { name: 'Username' });
  const save = settings.getByRole('button', { name: 'Save changes' });
  expect(username).toHaveAccessibleDescription('4–32 English letters, digits, - or _. 8 characters');

  fireEvent.change(username, { target: { value: 'a' } });
  const lengthAnnouncement = settings.getByText('Character count is outside the allowed range.');
  expect(lengthAnnouncement).toHaveAttribute('aria-live', 'polite');
  fireEvent.change(username, { target: { value: 'ab' } });
  expect(username).toHaveAccessibleDescription('4–32 English letters, digits, - or _. 2 characters');
  expect(lengthAnnouncement).toHaveTextContent('Character count is outside the allowed range.');
  fireEvent.change(username, { target: { value: 'abcd' } });
  expect(lengthAnnouncement).toHaveTextContent('Character count is within the allowed range.');

  for (const [draft, count] of [['abc', 3], ['x'.repeat(33), 33]] as const) {
    fireEvent.change(username, { target: { value: draft } });
    expect(username).toHaveAccessibleDescription(`4–32 English letters, digits, - or _. ${count} characters`);
    expect(username).toBeInvalid();
    expect(settings.queryByRole('alert')).toBeNull();
    await user.click(save);
    expect(settings.getByRole('alert')).toHaveTextContent('Enter a Username of 4–32 characters.');
    expect(username).toHaveFocus();
  }

  fireEvent.change(username, { target: { value: 'ri!1' } });
  expect(username).toBeValid();
  await user.click(save);
  expect(settings.getByRole('alert')).toHaveTextContent('Use 4–32 English letters, digits, hyphens, or underscores for your Username.');

  for (const [valid, count] of [['a_1-', 4], ['x'.repeat(32), 32]] as const) {
    fireEvent.change(username, { target: { value: valid } });
    expect(username).toHaveAccessibleDescription(`4–32 English letters, digits, - or _. ${count} characters`);
    expect(username).toBeValid();
    await user.click(save);
    expect((await settings.findByText('Username updated.')).closest('[role="status"]')).toBeVisible();
  }
});

it('shows simultaneous field errors for a taken Username and an invalid Nickname without losing drafts', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const fetchProfile = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      return Response.json({ error: 'validationFailed',
        fieldErrors: { username: 'usernameTaken', nickname: 'nicknameInvalid' } }, { status: 422 });
    }
    return Response.json({ nickname: '東風', username: 'eastwind' });
  });
  vi.stubGlobal('fetch', fetchProfile);
  const { user, settings } = await openSettings();
  const username = settings.getByRole('textbox', { name: 'Username' });
  const nickname = settings.getByRole('textbox', { name: 'Nickname' });
  const save = settings.getByRole('button', { name: 'Save changes' });
  fireEvent.change(nickname, { target: { value: '　' } });
  fireEvent.change(username, { target: { value: '東風' } });
  await user.click(save);
  expect(settings.getByRole('alert')).toHaveTextContent('Enter a Username of 4–32 characters.');
  expect(settings.getByRole('alert')).toHaveTextContent('Enter a Nickname.');
  expect(fetchProfile.mock.calls.filter(([, request]) => request?.method === 'PATCH')).toHaveLength(0);

  fireEvent.change(username, { target: { value: 'South-Wind' } });
  await user.click(save);
  expect(await settings.findByText('That Username is taken. Choose another.')).toBeVisible();
  expect(settings.getByRole('alert')).toHaveTextContent('Enter a Nickname.');
  expect(username).toHaveAccessibleDescription('4–32 English letters, digits, - or _. 10 characters That Username is taken. Choose another.');
  expect(nickname).toHaveAccessibleDescription('1–32 characters. Any writing system. 0 characters Enter a Nickname.');
  expect(username).toHaveValue('South-Wind');
  expect(nickname).toHaveValue('　');
});

it('confirms the saved Username and keeps the Nickname draft available for a manual retry', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const changes: unknown[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'PATCH') return Response.json({ nickname: '東風', username: 'eastwind' });
    changes.push(JSON.parse(String(init.body)));
    if (changes.length === 1) return Response.json({
      error: 'nicknameUnavailableAfterUsernameSaved', profile: { nickname: '東風', username: 'new-wind' },
    }, { status: 503 });
    return Response.json({ nickname: '南風', username: 'new-wind' });
  }));
  const { user, dialog, settings } = await openSettings();
  const username = settings.getByRole('textbox', { name: 'Username' });
  const nickname = settings.getByRole('textbox', { name: 'Nickname' });
  const save = settings.getByRole('button', { name: 'Save changes' });
  fireEvent.change(username, { target: { value: 'New-Wind' } });
  fireEvent.change(nickname, { target: { value: '  南風  ' } });
  await user.click(save);

  expect((await settings.findByRole('alert')).textContent)
    .toBe('Your Username was saved. We couldn’t save your Nickname right now. Please try again later.');
  expect(username).toHaveValue('new-wind');
  expect(nickname).toHaveValue('  南風  ');
  expect(dialog).toBeVisible();
  expect(save).toBeEnabled();
  expect(changes).toEqual([{ username: 'new-wind', nickname: '南風' }]);

  await user.click(save);
  expect((await settings.findByText('Nickname updated.')).closest('[role="status"]')).toBeVisible();
  expect(nickname).toHaveValue('南風');
  expect(changes).toEqual([{ username: 'new-wind', nickname: '南風' }, { nickname: '南風' }]);
});

it('counts trimmed graphemes and rejects empty, overlength, and oversized Nickname drafts', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  const fetchProfile = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') return Response.json({ ...JSON.parse(String(init.body)), username: 'eastwind' });
    return Response.json({ nickname: '東風', username: 'eastwind' });
  });
  vi.stubGlobal('fetch', fetchProfile);
  const { user, account, settings } = await openSettings();
  const nickname = settings.getByRole('textbox', { name: 'Nickname' });
  const save = settings.getByRole('button', { name: 'Save changes' });
  const graphemes = '東'.repeat(30) + 'é👩‍👩‍👧‍👦';
  const byteLimit = 'é' + '́'.repeat(511);

  for (const [draft, count, error] of [
    ['　 ', '0 characters', 'Enter a Nickname.'],
    [graphemes + '風', '33 characters', 'Shorten your Nickname to 32 characters or fewer.'],
    [byteLimit + '́', '1 character', 'This Nickname exceeds the storage limit. Try a shorter Nickname.'],
  ]) {
    fireEvent.change(nickname, { target: { value: draft } });
    expect(settings.getByText(count)).toBeVisible();
    expect(nickname).toBeInvalid();
    expect(settings.queryByRole('alert')).toBeNull();
    await user.click(save);
    expect(settings.getByRole('alert')).toHaveTextContent(error);
    expect(nickname).toHaveValue(draft);
  }
  expect(fetchProfile.mock.calls.filter(([, request]) => request?.method === 'PATCH')).toHaveLength(0);
  await user.click(settings.getByRole('button', { name: 'Close' }));
  await user.click(account);
  expect(within(screen.getByRole('region', { name: 'Account' })).getByText('東風')).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Account settings' }));
  const reopened = within(screen.getByRole('dialog', { name: 'Account settings' }));
  for (const [valid, count] of [[graphemes, '32 characters'], [byteLimit, '1 character']]) {
    const input = reopened.getByRole('textbox', { name: 'Nickname' });
    fireEvent.change(input, { target: { value: '　' + valid + '  ' } });
    expect(reopened.getByText(count)).toBeVisible();
    expect(input).toBeValid();
    await user.click(reopened.getByRole('button', { name: 'Save changes' }));
    expect((await reopened.findByText('Nickname updated.')).closest('[role="status"]')).toBeVisible();
    expect(input).toHaveValue(valid);
  }
});

it('keeps the Nickname draft after a temporary write failure and lets the player retry', async () => {
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en-GB']);
  let saves = 0;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'PATCH') return Response.json({ nickname: '東風', username: 'eastwind' });
    saves += 1;
    if (saves === 1) return Response.json({ error: 'accountUnavailable' }, { status: 503 });
    return Response.json({ ...JSON.parse(String(init.body)), username: 'eastwind' });
  }));
  const { user, dialog, settings } = await openSettings();
  const nickname = settings.getByRole('textbox', { name: 'Nickname' });
  const save = settings.getByRole('button', { name: 'Save changes' });
  fireEvent.change(nickname, { target: { value: '  南風  ' } });
  await user.click(save);

  expect(await settings.findByRole('alert')).toHaveTextContent('We couldn’t save your Nickname right now. Please try again later.');
  expect(dialog).toBeVisible();
  expect(nickname).toHaveValue('  南風  ');
  expect(save).toBeEnabled();
  expect(saves).toBe(1);

  await user.click(save);
  expect((await settings.findByText('Nickname updated.')).closest('[role="status"]')).toBeVisible();
  expect(settings.queryByRole('alert')).toBeNull();
  expect(nickname).toHaveValue('南風');
});
