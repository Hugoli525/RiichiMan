import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog, { AccountEmailCopy, AccountFormActions } from './AccountDialog';
import AccountFieldCount from './AccountFieldCount';
import AccountPasswordInput from './AccountPasswordInput';
import type { PasswordRecovery } from './account-client';
import type { RunAccountAction } from './AccountControls';
import { countPasswordCharacters, passwordCompromisedMessage, passwordMinimum, passwordMinimumMessage, verificationError } from './account-policy';

const screens = {
  email: { title: 'Reset your password', step: 1, label: 'Email address', submit: 'Send reset code' },
  code: { title: 'Check your email', step: 2, label: 'Verification code', submit: 'Verify code' },
  password: { title: 'Choose a new password', step: 3, label: 'New password', submit: 'Reset password and sign in' },
} as const;

const messages: Record<string, string> = {
  activationFailed: 'Your password was updated. Please sign in with your new password.',
  verificationInvalid: verificationError,
  rateLimited: 'Too many attempts. Wait a moment and try again.',
  passwordInvalid: 'Choose a stronger password and try again.',
  passwordCompromised: passwordCompromisedMessage,
};

function recoveryError(cause: unknown, fallback: string) {
  const key = cause instanceof Error ? cause.message : '';
  return messages[key] ?? fallback;
}

export default function AccountRecovery({ createRecovery, initialEmail, onBack, runAction, onComplete, onDismiss }: {
  createRecovery(): PasswordRecovery;
  initialEmail: string;
  onBack(): void;
  runAction: RunAccountAction;
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [recovery, setRecovery] = useState(createRecovery);
  const [step, setStep] = useState<keyof typeof screens>('email');
  const [email, setEmail] = useState(initialEmail);
  const [passwordCount, setPasswordCount] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [passwordRevealed, setPasswordRevealed] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState<{ message: string; field?: boolean }>();
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const screen = screens[step];
  const invalidPasswordLength = passwordCount !== undefined && passwordCount < passwordMinimum;

  function showFieldError(message: string) {
    setError({ message, field: true });
    field.current?.focus();
  }

  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      if (key === 'verificationInvalid' || key === 'passwordInvalid' || key === 'passwordCompromised') showFieldError(messages[key]);
      else setError({ message: recoveryError(cause, fallback) });
    } finally {
      setBusy(false);
    }
  }

  function runVerification(progress: string, request: () => Promise<void>, onComplete: () => void, fallback: string) {
    void run(() => runAction({ progress, request, onComplete, failure: () => '' }), fallback);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordRevealed(false);
    if (busy || !field.current) return;
    const input = field.current;
    if (step === 'email') {
      const address = email.trim();
      if (!address || !input.validity.valid) return showFieldError('Enter a valid email address.');
      runVerification('Sending verification code…', () => recovery.requestCode(address), () => {
        setEmail(address);
        setStep('code');
      }, 'We couldn’t request a recovery code. Please try again.');
    } else if (step === 'code') {
      const code = input.value.trim();
      if (!/^[0-9]{6}$/.test(code)) return showFieldError(verificationError);
      runVerification('Verifying code…', () => recovery.verifyCode(code),
        () => setStep('password'), 'We couldn’t verify this code. Please try again.');
    } else {
      const password = input.value;
      const submittedPasswordCount = countPasswordCharacters(password);
      setPasswordCount(submittedPasswordCount);
      if (submittedPasswordCount < passwordMinimum) return showFieldError(passwordMinimumMessage);
      const fallback = 'We couldn’t finish resetting your password. Please try again.';
      void run(() => runAction({
        progress: 'Resetting password…',
        request: async (expectSession) => {
          await recovery.finish(password, expectSession);
          return 'Password updated. You’re signed in.';
        },
        failure: (cause) => recoveryError(cause, fallback),
        onComplete,
      }), fallback);
    }
  }

  function resend() {
    runVerification('Resending verification code…', () => recovery.resendCode(), () => {
      setNotice('If the address belongs to an account, we’ll send another code.');
      if (field.current) {
        field.current.value = '';
        field.current.focus();
      }
    }, 'We couldn’t request a recovery code. Please try again.');
  }

  const description = step === 'email' ? t('Enter the verified email address for your account.')
    : step === 'code' && (
      <span id={id + '-destination'}>
        <AccountEmailCopy template="If {email} belongs to an account, we’ll send a code there." email={email} />
      </span>
    );

  const input = {
    ref: field,
    id,
    name: step,
    'data-account-initial': '',
    readOnly: busy,
    required: true,
    onChange(event: ChangeEvent<HTMLInputElement>) {
      if (step === 'email') setEmail(event.target.value);
      if (step === 'password') setPasswordCount(countPasswordCharacters(event.target.value));
      if (error?.field) setError(undefined);
    },
    'aria-invalid': Boolean(error?.field) || (step === 'password' && invalidPasswordLength),
    'aria-describedby': [
      step === 'code' && id + '-destination',
      step === 'password' && id + '-hint',
      error?.field && id + '-error',
    ].filter(Boolean).join(' ') || undefined,
  };

  return (
    <AccountDialog title={screen.title} step={screen.step} description={description}
      busy={busy} onDismiss={onDismiss} focusKey={step}>
      <form className="account-form" onSubmit={submit} aria-busy={busy} noValidate>
        <div className={step === 'code' ? 'account-field account-code' : 'account-field'} key={step}>
          <label htmlFor={id}>{t(screen.label)}</label>
          {step === 'password' ? (
            <>
              <AccountPasswordInput {...input} autoComplete="new-password" passwordLabel="New password"
                revealed={passwordRevealed} onRevealChange={setPasswordRevealed} />
              <AccountFieldCount id={id + '-hint'} hint={passwordMinimumMessage} count={passwordCount ?? 0}
                invalid={invalidPasswordLength} />
            </>
          ) : (
            <input {...input} type={step === 'code' ? 'text' : 'email'}
              autoComplete={step === 'email' ? 'email' : 'one-time-code'}
              autoCapitalize={step === 'email' ? 'none' : undefined} spellCheck={false}
              inputMode={step === 'code' ? 'numeric' : undefined} maxLength={step === 'code' ? 6 : undefined}
              value={step === 'email' ? email : undefined} />
          )}
        </div>
        <AccountFormActions busy={busy} submit={screen.submit} kind={error && 'error'}>
          {error && <p id={id + '-error'}>{t(error.message)}</p>}
        </AccountFormActions>
      </form>
      {step === 'email' && (
        <div className="account-links">
          <button className="account-text-button" type="button" disabled={busy} onClick={onBack}>{t('Back to sign in')}</button>
        </div>
      )}
      {step === 'code' && (
        <>
          <div className="account-links">
            <button className="account-text-button" type="button" disabled={busy} onClick={resend}>{t('Resend code')}</button>
            <button className="account-text-button" type="button" disabled={busy} onClick={() => {
              setError(undefined);
              setNotice('');
              setRecovery(createRecovery);
              setStep('email');
            }}>{t('Change email')}</button>
          </div>
          <p className="account-notice" role="status">{notice && t(notice)}</p>
        </>
      )}
    </AccountDialog>
  );
}
