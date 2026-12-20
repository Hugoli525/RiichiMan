import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import type { ChangePassword } from './account-client';
import { countPasswordCharacters, passwordCompromisedMessage, passwordMinimum, passwordMinimumMessage } from './account-policy';
import AccountFieldCount from './AccountFieldCount';
import AccountPasswordInput from './AccountPasswordInput';

interface PasswordChangeProps {
  changePassword: ChangePassword;
  busy: boolean;
  focusForgotPassword?: boolean;
  onForgotPassword?(): void;
  onStatusChange(status: 'idle' | 'submitting' | 'verifying'): void;
  onBack(): void;
  onChanged(): void;
}

interface Feedback {
  field?: 'current' | 'new';
  message: string;
}

const errors: Partial<Record<string, Feedback>> = {
  currentPasswordIncorrect: { field: 'current', message: 'Your current password is incorrect. Try again.' },
  passwordCompromised: { field: 'new', message: passwordCompromisedMessage },
  passwordInvalid: { field: 'new', message: 'Choose a stronger password and try again.' },
  rateLimited: { message: 'Too many attempts. Wait a moment and try again.' },
};

export default function AccountPasswordChange({ changePassword, busy, focusForgotPassword, onForgotPassword,
  onStatusChange, onChanged, onBack }: PasswordChangeProps) {
  const { t } = useLanguage();
  const currentId = useId();
  const newId = useId();
  const errorId = useId();
  const currentInput = useRef<HTMLInputElement>(null);
  const newInput = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [currentRevealed, setCurrentRevealed] = useState(false);
  const [newRevealed, setNewRevealed] = useState(false);
  const [count, setCount] = useState<number>();
  const [error, setError] = useState<Feedback>();
  const [focusRecoveryEntry, setFocusRecoveryEntry] = useState(focusForgotPassword);
  const invalidLength = count !== undefined && count < passwordMinimum;

  useLayoutEffect(() => () => pending.current?.abort(), []);

  function showError(feedback: Feedback) {
    setError(feedback);
    if (feedback.field === 'current') currentInput.current?.focus();
    if (feedback.field === 'new') newInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCurrentRevealed(false);
    setNewRevealed(false);
    if (pending.current || !currentInput.current || !newInput.current) return;
    const currentPassword = currentInput.current.value;
    const newPassword = newInput.current.value;
    const submittedCount = countPasswordCharacters(newPassword);
    setCount(submittedCount);
    if (!currentPassword) return showError({ field: 'current', message: 'Enter your current password.' });
    if (submittedCount < passwordMinimum) return showError({ field: 'new', message: passwordMinimumMessage });

    const attempt = new AbortController();
    pending.current = attempt;
    setError(undefined);
    onStatusChange('submitting');
    try {
      const result = await changePassword(currentPassword, newPassword, {
        signal: attempt.signal,
        onReverification: () => { if (!attempt.signal.aborted) onStatusChange('verifying'); },
      });
      if (!attempt.signal.aborted && result === 'changed') onChanged();
    } catch (cause) {
      if (!attempt.signal.aborted) {
        const key = cause instanceof Error ? cause.message : '';
        showError(errors[key] ?? { message: 'We couldn’t change your password. Please try again.' });
      }
    } finally {
      if (!attempt.signal.aborted) onStatusChange('idle');
      pending.current = null;
    }
  }

  return (
    <form className="account-form" onSubmit={submit} aria-busy={busy} noValidate>
      <div>
        <div className="account-field">
          <label htmlFor={currentId}>{t('Current password')}</label>
          <AccountPasswordInput id={currentId} name="currentPassword" ref={currentInput} required readOnly={busy}
            data-account-initial={focusRecoveryEntry || error?.field === 'new' ? undefined : ''}
            autoComplete="current-password" passwordLabel="Current password"
            aria-invalid={error?.field === 'current'} aria-describedby={error?.field === 'current' ? errorId : undefined}
            revealed={currentRevealed} onRevealChange={setCurrentRevealed}
            onChange={() => { if (error?.field === 'current') setError(undefined); }} />
        </div>
        {onForgotPassword && (
          <button className="account-text-button account-password-recovery-entry" type="button" disabled={busy}
            data-account-initial={focusRecoveryEntry ? '' : undefined} onFocus={() => setFocusRecoveryEntry(false)}
            onClick={onForgotPassword}>
            {t('Forgot password?')}
          </button>
        )}
      </div>
      <div className="account-field">
        <label htmlFor={newId}>{t('New password')}</label>
        <AccountPasswordInput id={newId} name="newPassword" ref={newInput} required readOnly={busy}
          data-account-initial={error?.field === 'new' ? '' : undefined}
          autoComplete="new-password" passwordLabel="New password" revealed={newRevealed} onRevealChange={setNewRevealed}
          aria-invalid={invalidLength || error?.field === 'new'}
          aria-describedby={error?.field === 'new' && error.message !== passwordMinimumMessage ? `${newId}-hint ${errorId}` : `${newId}-hint`}
          onChange={(event) => {
            setCount(countPasswordCharacters(event.currentTarget.value));
            if (error?.field === 'new') setError(undefined);
          }} />
        <AccountFieldCount id={newId + '-hint'} hint={passwordMinimumMessage} count={count ?? 0} invalid={invalidLength} />
      </div>
      <p className="account-password-session-note">
        {t('You’ll stay signed in on this browser. Your other sessions will be signed out.')}
      </p>
      {error && <p className="account-feedback account-password-error" id={errorId} data-kind="error" role="alert">
        {t(error.message)}
      </p>}
      <div className="account-password-actions">
        <button className="account-secondary" type="button" disabled={busy} onClick={onBack}>{t('Back')}</button>
        <button className="account-primary" type="submit" disabled={busy}>{t('Update password')}</button>
      </div>
    </form>
  );
}
