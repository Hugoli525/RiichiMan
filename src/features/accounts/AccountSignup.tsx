import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import { isUsername, nicknameDetails, nicknameIssue, nicknameLimit } from './account-policy';
import { readAccountProfile, requestAccountProfile, type AccountAuth, type AccountProfile } from './account-client';
import type { PendingAccountProfile } from './account-profile-draft';

interface SignupProps {
  auth: AccountAuth;
  pendingProfile: PendingAccountProfile | null;
  setupSubject?: string;
  onPendingProfile(draft: PendingAccountProfile): void;
  onComplete(profile: AccountProfile, subject: string): void;
  onDismiss(): void;
}

type Step = 'email' | 'code' | 'details' | 'profile';
type Field = 'username' | 'nickname' | 'password';

const fieldMessages: Record<string, { field: Field; text: string }> = {
  usernameTaken: { field: 'username', text: 'This Username is already taken.' },
  usernameInvalid: { field: 'username', text: 'Use 4–32 English letters, digits, hyphens, or underscores.' },
  passwordInvalid: { field: 'password', text: 'Choose a stronger password and try again.' },
};
const formMessages: Record<string, string> = {
  emailUnavailable: 'This email address is already in use.',
  verificationInvalid: 'Enter the latest verification code, or request a new one.',
  rateLimited: 'Too many attempts. Wait a moment and try again.',
};

export default function AccountSignup({ auth, pendingProfile, setupSubject, onPendingProfile, onComplete, onDismiss }: SignupProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const formId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<Step>(setupSubject ? 'profile' : 'email');
  const [confirmNickname] = useState(Boolean(setupSubject && !pendingProfile));
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const nicknameState = nicknameDetails(nickname);
  const nicknameTooLong = nicknameState.count > nicknameLimit;
  const title = step === 'code' ? 'Verify your email'
    : step === 'details' ? 'Choose your Account details'
    : step === 'profile' ? 'Finish setting up your Account' : 'Create an account';

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  useLayoutEffect(() => {
    dialog.current?.querySelector<HTMLElement>('[data-account-initial]')?.focus();
  }, [step]);

  function focusField(field: Field) {
    document.getElementById(formId + '-' + field)?.focus();
  }

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onDismiss();
  }

  function clearFeedback() {
    setError('');
    setNotice('');
    setFieldErrors({});
  }

  async function run(action: () => Promise<void>, fallback: string) {
    if (busy) return;
    clearFeedback();
    setBusy(true);
    try {
      await action();
    } catch (cause) {
      const key = cause instanceof Error ? cause.message : '';
      const fieldMessage = fieldMessages[key];
      if (fieldMessage) {
        setFieldErrors({ [fieldMessage.field]: fieldMessage.text });
        focusField(fieldMessage.field);
      } else setError(formMessages[key] ?? fallback);
    } finally {
      setBusy(false);
    }
  }

  async function saveProfile(draft: PendingAccountProfile, token: string) {
    const profile = await readAccountProfile(await requestAccountProfile(token, draft.nickname));
    dialog.current?.close();
    onComplete(profile, draft.subject);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 'email') {
      void run(async () => {
        await auth.beginSignup(email.trim());
        setCode('');
        setStep('code');
      }, 'We couldn’t send a verification code. Please try again.');
    } else if (step === 'code') {
      void run(async () => {
        await auth.verifyEmailCode(code);
        setStep('details');
      }, 'We couldn’t verify this code. Please try again.');
    } else if (step === 'details') {
      const errors: Partial<Record<Field, string>> = {};
      if (!isUsername(username)) errors.username = fieldMessages.usernameInvalid.text;
      if (nicknameState.overByteLimit) errors.nickname = 'This Nickname exceeds the 1,024-byte limit.';
      else if (nicknameTooLong) errors.nickname = 'Use 32 characters or fewer for your Nickname.';
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        focusField(errors.username ? 'username' : 'nickname');
        return;
      }
      void run(async () => {
        const session = await auth.finishSignup(username.toLowerCase(), password);
        const draft = { subject: session.subject, nickname: nicknameState.nickname || username };
        onPendingProfile(draft);
        setStep('profile');
        setPassword('');
        if (!session.token) throw new Error('Session unavailable.');
        await saveProfile(draft, session.token);
      }, 'We couldn’t finish setting up your Account. Please try again.');
    } else {
      let draft = pendingProfile;
      if (confirmNickname && setupSubject) {
        const issue = nicknameIssue(nicknameState);
        if (issue) {
          setFieldErrors({ nickname: issue === 'required' ? 'Enter a Nickname.'
            : issue === 'bytes' ? 'This Nickname exceeds the 1,024-byte limit.'
            : 'Use 32 characters or fewer for your Nickname.' });
          focusField('nickname');
          return;
        }
        draft = { subject: setupSubject, nickname: nicknameState.nickname };
      }
      if (!draft) return;
      const profileDraft = draft;
      void run(async () => {
        onPendingProfile(profileDraft);
        const token = await auth.getToken();
        if (!token || auth.subject !== profileDraft.subject) throw new Error('Session unavailable.');
        await saveProfile(profileDraft, token);
      }, 'We couldn’t finish setting up your Account. Please try again.');
    }
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}>
      <div className="account-flow">
        <div className="account-dialog-heading">
          <h2 id={titleId} tabIndex={step === 'profile' && !confirmNickname ? -1 : undefined}
            data-account-initial={step === 'profile' && !confirmNickname ? '' : undefined}>{t(title)}</h2>
          <button type="button" className="account-close" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        {step === 'code' && <p className="account-copy">{t('Enter the code sent to {email}.', { email })}</p>}
        {step === 'profile' && <p className="account-copy">{t('Save your Nickname to finish your RiichiMan profile.')}</p>}
        <form className="account-form" onSubmit={submit} aria-busy={busy}>
          {step === 'email' && (
            <>
              <label className="account-field">
                {t('Email address')}
                <input data-account-initial type="email" autoComplete="email" required value={email}
                  onChange={(event) => setEmail(event.target.value)} />
              </label>
              <div id="clerk-captcha" />
            </>
          )}
          {step === 'code' && (
            <label className="account-field account-code">
              {t('Verification code')}
              <input data-account-initial autoComplete="one-time-code" inputMode="numeric"
                pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} />
            </label>
          )}
          {step === 'details' && (
            <>
              <div className="account-field">
                <label htmlFor={formId + '-username'}>{t('Username')}</label>
                <input id={formId + '-username'} data-account-initial autoComplete="username" autoCapitalize="none"
                  spellCheck={false} required value={username} onChange={(event) => {
                    setUsername(event.target.value);
                    setFieldErrors((previous) => ({ ...previous, username: undefined }));
                  }} aria-describedby={formId + '-username-hint'}
                  aria-invalid={Boolean(fieldErrors.username)} />
                <small id={formId + '-username-hint'} className={fieldErrors.username ? 'account-error' : undefined}>
                  {t(fieldErrors.username ?? fieldMessages.usernameInvalid.text)}
                </small>
              </div>
              <div className="account-field">
                <div className="account-field-meta">
                  <label htmlFor={formId + '-nickname'}>{t('Nickname')}</label>
                  <small>{t('Optional')}</small>
                </div>
                <input id={formId + '-nickname'} autoComplete="nickname" value={nickname} onChange={(event) => {
                  setNickname(event.target.value);
                  setFieldErrors((previous) => ({ ...previous, nickname: undefined }));
                }} aria-describedby={formId + '-nickname-hint'}
                  aria-invalid={Boolean(fieldErrors.nickname) || nicknameState.overByteLimit || nicknameTooLong} />
                <div id={formId + '-nickname-hint'} className="account-field-meta">
                  <small className={fieldErrors.nickname ? 'account-error' : undefined}>
                    {t(fieldErrors.nickname ?? 'Defaults to your Username as typed.')}
                  </small>
                  <small className={nicknameTooLong || nicknameState.overByteLimit ? 'account-error' : undefined}>
                    {t('{count} / {limit} characters', { count: nicknameState.count, limit: nicknameLimit })}
                  </small>
                </div>
              </div>
              <div className="account-field">
                <label htmlFor={formId + '-password'}>{t('Password')}</label>
                <input id={formId + '-password'} type="password" autoComplete="new-password" required
                  value={password} onChange={(event) => {
                    setPassword(event.target.value);
                    setFieldErrors((previous) => ({ ...previous, password: undefined }));
                  }} aria-invalid={Boolean(fieldErrors.password)}
                  aria-describedby={fieldErrors.password ? formId + '-password-error' : undefined} />
                {fieldErrors.password && <small className="account-error" id={formId + '-password-error'}>
                  {t(fieldErrors.password)}
                </small>}
              </div>
            </>
          )}
          {step === 'profile' && confirmNickname && (
            <div className="account-field">
              <label htmlFor={formId + '-nickname'}>{t('Nickname')}</label>
              <input id={formId + '-nickname'} data-account-initial autoComplete="nickname" required value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value);
                  setFieldErrors({});
                }} aria-invalid={Boolean(fieldErrors.nickname) || nicknameTooLong || nicknameState.overByteLimit}
                aria-describedby={formId + '-nickname-hint'} />
              <div id={formId + '-nickname-hint'} className="account-field-meta">
                {fieldErrors.nickname && <small className="account-error">{t(fieldErrors.nickname)}</small>}
                <small className={nicknameTooLong || nicknameState.overByteLimit ? 'account-error' : undefined}>
                  {t('{count} / {limit} characters', { count: nicknameState.count, limit: nicknameLimit })}
                </small>
              </div>
            </div>
          )}
          {error && <p className="account-error" role="alert">{t(error)}</p>}
          {notice && <p className="account-copy" role="status">{t(notice)}</p>}
          <button className="account-primary" type="submit" disabled={busy}>
            {t(step === 'email' ? 'Send verification code' : step === 'code' ? 'Verify email'
              : step === 'details' ? 'Create account' : confirmNickname && !error ? 'Finish setup' : 'Retry setup')}
          </button>
        </form>
        {step === 'profile' && (
          <button className="account-secondary" type="button" disabled={busy} onClick={dismiss}>
            {t('Return to the tool')}
          </button>
        )}
        {step === 'code' && (
          <div className="account-links">
            <button type="button" className="account-text-button" disabled={busy} onClick={() => {
              void run(async () => {
                await auth.resendEmailCode();
                setCode('');
                setNotice('A new verification code was sent.');
                dialog.current?.querySelector<HTMLElement>('[data-account-initial]')?.focus();
              }, 'We couldn’t resend the verification code. Please try again.');
            }}>{t('Resend code')}</button>
            <button type="button" className="account-text-button" disabled={busy} onClick={() => {
              clearFeedback();
              setCode('');
              setStep('email');
            }}>{t('Change email')}</button>
          </div>
        )}
      </div>
    </dialog>
  );
}
