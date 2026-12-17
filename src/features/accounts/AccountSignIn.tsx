import { useId, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog, { AccountFormActions } from './AccountDialog';
import AccountRecovery from './AccountRecovery';
import type { AccountAuth, PasswordRecovery } from './account-client';

const messages: Record<string, string> = {
  invalidCredentials: 'Check your Username or email and password, then try again.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
};

export default function AccountSignIn({ signIn, recovery, expired, onCreateAccount, onComplete, onDismiss }: {
  signIn: AccountAuth['signInWithPassword'];
  recovery?: PasswordRecovery;
  expired: boolean;
  onCreateAccount(): void;
  onComplete(message: string): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field?: 'identifier' | 'password' }>();
  const [recoveryEmail, setRecoveryEmail] = useState<string | null>(null);
  const identifierInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const errorId = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
      onComplete('You’re signed in.');
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      setError({ message: messages[key] ?? 'We couldn’t sign you in. Please try again.',
        field: key === 'invalidCredentials' ? 'password' : undefined });
      if (key === 'invalidCredentials') passwordInput.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  if (recoveryEmail !== null && recovery) {
    return <AccountRecovery recovery={recovery} initialEmail={recoveryEmail} onComplete={onComplete}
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
        <label className="account-field">
          {t('Password')}
          <input ref={passwordInput} name="password" type="password" autoComplete="current-password" required
            readOnly={busy} aria-invalid={error?.field === 'password'}
            aria-describedby={error?.field === 'password' ? errorId : undefined}
            onChange={() => { if (error?.field === 'password') setError(undefined); }} />
        </label>
        <AccountFormActions busy={busy} submit="Sign in" kind={error && 'error'}>
          {error && <p id={errorId}>{t(error.message)}</p>}
        </AccountFormActions>
      </form>
      {recovery && (
        <div className="account-links">
          <button className="account-text-button" type="button" disabled={busy} onClick={() => {
            const identifier = identifierInput.current?.value.trim() ?? '';
            setError(undefined);
            setRecoveryEmail(identifier.includes('@') ? identifier : '');
          }}>{t('Forgot password?')}</button>
        </div>
      )}
      <div className="account-footer">
        {t('New to RiichiMan?')}
        <button className="account-text-button" type="button" disabled={busy} onClick={onCreateAccount}>
          {t('Create an account')}
        </button>
      </div>
    </AccountDialog>
  );
}
