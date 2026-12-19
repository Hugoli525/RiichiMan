import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ClerkAPIResponseError } from '@clerk/react/errors';
import { afterEach, expect, it, vi } from 'vitest';
import ClerkAccountApp from '../src/features/accounts/ClerkAccountApp';

type Reset = { newPassword: string; signOutOfOtherSessions: boolean };
type VerificationPrompt = {
  resetPassword: { password: string; signOutOfOtherSessions: boolean };
  afterVerification(result: { passwordReset?: Reset }): void;
  afterVerificationCancelled(): void;
};

const clerk = vi.hoisted(() => ({
  session: { id: 'session_one', user: { id: 'user_player' }, getToken: vi.fn().mockResolvedValue('account-session') },
  user: { id: 'user_player', updatePassword: vi.fn() },
  __internal_openReverification: vi.fn<(prompt: VerificationPrompt) => void>(),
  __internal_closeReverification: vi.fn(),
}));

vi.mock('@clerk/react', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@clerk/react')>();
  const { ClerkInstanceContext } = await import('@clerk/shared/react');
  return {
    ...sdk,
    ClerkProvider: ({ children }: { children: React.ReactNode }) => (
      <ClerkInstanceContext.Provider value={{ value: clerk as unknown as ReturnType<typeof sdk.useClerk> }}>
        {children}
      </ClerkInstanceContext.Provider>
    ),
    useAuth: () => ({ isLoaded: true, isSignedIn: true, userId: clerk.user.id }),
    useSignIn: () => ({}),
    useSignUp: () => ({}),
  };
});

vi.mock('@clerk/react/legacy', () => ({ useSignIn: () => ({ isLoaded: false }) }));

Object.assign(HTMLDialogElement.prototype, {
  showModal(this: HTMLDialogElement) { this.open = true; },
  close(this: HTMLDialogElement) { this.open = false; },
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
