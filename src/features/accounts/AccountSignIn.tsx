import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog from './AccountDialog';
import AccountRecovery from './AccountRecovery';
import type { AccountAuth, PasswordRecovery } from './account-client';

const messages: Record<string, string> = {
  invalidCredentials: 'Check your Username or email and password, then try again.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
};

export default function AccountSignIn({ signIn, recovery, onComplete, onDismiss }: {
  signIn: AccountAuth['signInWithPassword'];
  recovery?: PasswordRecovery;
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovering, setRecovering] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const identifier = String(form.get('identifier')).trim();
    const password = String(form.get('password'));
    setError('');
    setBusy(true);
    try {
      await signIn(identifier, password);
      onComplete();
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      setError(messages[key] ?? 'We couldn’t sign you in. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (recovering && recovery) {
    return <AccountRecovery recovery={recovery} onComplete={onComplete} onDismiss={onDismiss} />;
  }

  return (
    <AccountDialog title="Sign in" busy={busy} onDismiss={onDismiss}>
      <form className="account-form" onSubmit={submit} aria-busy={busy}>
        <label className="account-field">
          {t('Username or email')}
          <input name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false}
            required data-account-initial />
        </label>
        <label className="account-field">
          {t('Password')}
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {error && <p className="account-error" role="alert">{t(error)}</p>}
        <button className="account-primary" type="submit" disabled={busy}>{t('Sign in')}</button>
      </form>
      {recovery && (
        <button className="account-text-button" type="button" disabled={busy} onClick={() => setRecovering(true)}>
          {t('Forgot password?')}
        </button>
      )}
    </AccountDialog>
  );
}
