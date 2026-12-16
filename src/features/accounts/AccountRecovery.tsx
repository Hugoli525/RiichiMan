import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog from './AccountDialog';
import type { PasswordRecovery } from './account-client';

const confirmation = 'If this email is associated with an Account, you’ll receive a recovery code.';
const messages: Record<string, string> = {
  verificationInvalid: 'Enter the latest verification code, or request a new one.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
  passwordInvalid: 'Choose a stronger password and try again.',
};

export default function AccountRecovery({ recovery, onComplete, onDismiss }: {
  recovery: PasswordRecovery;
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [step, setStep] = useState<'email' | 'code' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    field.current?.focus();
  }, [step]);

  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return;
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      setError(messages[key] ?? fallback);
    } finally {
      setBusy(false);
    }
  }

  function sendCode() {
    void run(async () => {
      if (step === 'email') {
        await recovery.requestCode(email.trim());
        setStep('code');
      } else {
        await recovery.resendCode();
        if (field.current) {
          field.current.value = '';
          field.current.focus();
        }
      }
    }, 'We couldn’t request a recovery code. Please try again.');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 'email') {
      sendCode();
    } else if (step === 'code') {
      const code = String(new FormData(event.currentTarget).get('code'));
      void run(async () => {
        await recovery.verifyCode(code);
        setStep('password');
      }, 'We couldn’t verify this code. Please try again.');
    } else {
      const password = String(new FormData(event.currentTarget).get('password'));
      void run(async () => {
        await recovery.finish(password);
        onComplete();
      }, 'We couldn’t finish resetting your password. Please try again.');
    }
  }

  return (
    <AccountDialog title="Reset your password" busy={busy} onDismiss={onDismiss}>
      {step === 'code' && <p className="account-copy" role="status">{t(confirmation)}</p>}
      <form className="account-form" onSubmit={submit} aria-busy={busy}>
        {step === 'email' && (
          <label className="account-field" key="email">
            {t('Email address')}
            <input ref={field} type="email" autoComplete="email" required readOnly={busy} value={email}
              onChange={(event) => setEmail(event.target.value)} />
          </label>
        )}
        {step === 'code' && (
          <label className="account-field account-code" key="code">
            {t('Recovery code')}
            <input ref={field} name="code" autoComplete="one-time-code" inputMode="numeric"
              pattern="[0-9]{6}" maxLength={6} required readOnly={busy} />
          </label>
        )}
        {step === 'password' && (
          <label className="account-field" key="password">
            {t('New password')}
            <input ref={field} name="password" type="password" autoComplete="new-password" required readOnly={busy} />
          </label>
        )}
        {error && <p className="account-error" role="alert">{t(error)}</p>}
        <button className="account-primary" type="submit" disabled={busy}>
          {t(step === 'email' ? 'Send recovery code' : step === 'code' ? 'Verify code' : 'Save password and sign in')}
        </button>
      </form>
      {step === 'code' && (
        <div className="account-links">
          <button className="account-text-button" type="button" disabled={busy} onClick={sendCode}>{t('Resend code')}</button>
          <button className="account-text-button" type="button" disabled={busy} onClick={() => {
            setError('');
            setStep('email');
          }}>{t('Change email')}</button>
        </div>
      )}
    </AccountDialog>
  );
}
