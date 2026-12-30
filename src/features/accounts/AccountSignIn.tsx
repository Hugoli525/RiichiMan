import { useId, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog, { AccountFormActions } from './AccountDialog';
import AccountPasswordInput from './AccountPasswordInput';
import AccountRecovery from './AccountRecovery';
import type { PasswordRecovery } from './account-client';
import type { RunAccountAction } from './AccountControls';

const messages: Record<string, string> = {
  invalidCredentials: 'Check your Username or email and password, then try again.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
};

export function signInError(cause: unknown) {
  const key = cause instanceof Error ? cause.message : '';
  return messages[key] ?? 'We couldn’t sign you in. Please try again.';
}

export default function AccountSignIn({ signIn, recovery, expired, startInRecovery, onCreateAccount, runAction, onComplete, onDismiss }: {
  signIn(identifier: string, password: string): Promise<void>;
  recovery?(): PasswordRecovery;
  expired: boolean;
  startInRecovery?: boolean;
  onCreateAccount(): void;
  runAction: RunAccountAction;
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [passwordRevealed, setPasswordRevealed] = useState(false);
  const [error, setError] = useState<{ message: string; field?: 'identifier' | 'password' }>();
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(startInRecovery ? '' : null);
  const identifierInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const passwordId = useId();
  const errorId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordRevealed(false);
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const identifier = String(form.get('identifier')).trim();
    const password = String(form.get('password'));
    if (!identifier) {
      setError({ message: 'Enter your Username or email.', field: 'identifier' });
      identifierInput.current?.focus();
      return;
    }
    if (!password) {
      setError({ message: messages.invalidCredentials, field: 'password' });
      passwordInput.current?.focus();
      return;
    }
    setError(undefined);
    setBusy(true);
    try {
      await signIn(identifier, password);
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      setError({ message: signInError(cause),
        field: key === 'invalidCredentials' ? 'password' : undefined });
      if (key === 'invalidCredentials') passwordInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  if (recoveryEmail !== null && recovery) {
    return <AccountRecovery createRecovery={recovery} initialEmail={recoveryEmail} runAction={runAction} onComplete={onComplete}
      onBack={() => setRecoveryEmail(null)} onDismiss={onDismiss} />;
  }

  return (
    <AccountDialog title="Sign in" busy={busy} onDismiss={onDismiss}
      description={expired && t('Your session ended. Sign in again to open your account.')}>
      <form className="account-form" onSubmit={submit} aria-busy={busy} noValidate>
        <label className="account-field">
          {t('Username or email')}
          <input ref={identifierInput} name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false}
            required data-account-initial readOnly={busy} aria-invalid={error?.field === 'identifier'}
            aria-describedby={error?.field === 'identifier' ? errorId : undefined}
            onChange={() => { if (error?.field === 'identifier') setError(undefined); }} />
        </label>
        <div className="account-field">
          <label htmlFor={passwordId}>{t('Password')}</label>
          <AccountPasswordInput ref={passwordInput} id={passwordId} name="password" autoComplete="current-password" required
            passwordLabel="Password" revealed={passwordRevealed} onRevealChange={setPasswordRevealed}
            readOnly={busy} aria-invalid={error?.field === 'password'}
            aria-describedby={error?.field === 'password' ? errorId : undefined}
            onChange={() => { if (error?.field === 'password') setError(undefined); }} />
        </div>
        <AccountFormActions busy={busy} submit="Sign in" kind={error && 'error'}>
          {error && <p id={errorId}>{t(error.message)}</p>}
        </AccountFormActions>
        {recovery && (
          <div className="account-links">
            <button className="account-text-button" type="button" disabled={busy} onClick={() => {
              const identifier = identifierInput.current?.value.trim() ?? '';
              setPasswordRevealed(false);
              setError(undefined);
              setRecoveryEmail(identifier.includes('@') ? identifier : '');
            }}>{t('Forgot password?')}</button>
          </div>
        )}
        <div className="account-footer">
          <span>{t('New to RiichiMan?')}</span>
          <button className="account-text-button" type="button" disabled={busy} onClick={onCreateAccount}>
            {t('Create an account')}
          </button>
        </div>
      </form>
    </AccountDialog>
  );
}
