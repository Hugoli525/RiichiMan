import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import AccountDialog, { AccountEmailCopy, AccountFormActions } from './AccountDialog';
import AccountFieldCount from './AccountFieldCount';
import AccountPasswordInput from './AccountPasswordInput';
import { useLanguage } from '../../i18n/language';
import { usePublishedPolicies } from '../policies/policy-context';
import PolicyContent from '../policies/PolicyContent';
import { policyOrder, policyTitles, signupTerms, type PolicyKind } from '../policies/policy-publication';
import {
  countPasswordCharacters, isUsername, isUsernameLengthValid, nicknameDetails, nicknameHint, nicknameIssue, nicknameLengthError,
  nicknameLimit, nicknameStorageError, passwordCompromisedMessage, passwordMinimum, passwordMinimumMessage,
  usernameFormatError, usernameHint, usernameLengthError, usernameTakenError, verificationError,
} from './account-policy';
import type { AccountAuth } from './account-client';
import type { RunAccountAction } from './AccountControls';
import type { PendingAccountProfile } from './account-profile-draft';

export interface SignupCredentials {
  username: string;
  password: string;
  signupId: string;
  onCreated(): void;
}

interface SignupProps {
  auth: AccountAuth;
  runAction: RunAccountAction;
  pendingProfile: PendingAccountProfile | null;
  setupSubject?: string;
  resumeSignupId?: string;
  returnLabel: string;
  onSignIn(): void;
  onSubmitProfile(nickname: string, credentials?: SignupCredentials): Promise<void>;
  onDismiss(): void;
}

type SignupStep = 'email' | 'code' | 'profile' | { signupId: string };
type Field = 'email' | 'agreement' | 'code' | 'username' | 'nickname' | 'password';

const fieldMessages: Record<string, { field: Field; text: string }> = {
  usernameTaken: { field: 'username', text: usernameTakenError },
  usernameInvalid: { field: 'username', text: usernameFormatError },
  passwordInvalid: { field: 'password', text: 'Choose a stronger password and try again.' },
  passwordCompromised: { field: 'password', text: passwordCompromisedMessage },
  emailUnavailable: { field: 'email', text: 'This email is already in use. Sign in or use another email.' },
  verificationInvalid: { field: 'code', text: verificationError },
};
const screens = {
  email: { title: 'Create an account', step: 1, submit: 'Send code' },
  code: { title: 'Check your email', step: 2, submit: 'Verify code' },
  details: { title: 'Set up your account', step: 3, submit: 'Create account' },
  profile: { title: 'Finish setting up your account', step: undefined, submit: 'Retry setup' },
} as const;
export const profileErrors = {
  setupFailed: 'Your email is verified. We couldn’t save your account details.',
  retryFailed: 'We couldn’t finish setting up your Account. Please try again.',
};
const signupFailure = 'We couldn’t create your account. Please try again.';
const termsChanged = 'Reload this page to review the current Terms of Service and try again.';

export function signupError(cause: unknown, fallback = signupFailure) {
  const key = cause instanceof Error ? cause.message : '';
  if (key === 'termsChanged') return termsChanged;
  if (key === 'rateLimited') return 'Too many attempts. Wait a moment and try again.';
  return fieldMessages[key]?.text ?? fallback;
}

export default function AccountSignup({
  auth, runAction, pendingProfile, setupSubject, resumeSignupId, returnLabel, onSignIn, onSubmitProfile, onDismiss,
}: SignupProps) {
  const { t } = useLanguage();
  const policies = usePublishedPolicies();
  const { getSignupTerms, abandonSignup } = auth;
  const [termsVersion, setTermsVersion] = useState<string | null | undefined>(getSignupTerms ? undefined : null);
  const publishedTerms = signupTerms(policies);
  const terms = publishedTerms?.version === termsVersion ? publishedTerms : undefined;
  const formId = useId();
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const policyOpener = useRef<HTMLButtonElement>(null);
  const [stage, setStep] = useState<SignupStep>(setupSubject ? 'profile' : resumeSignupId ? { signupId: resumeSignupId } : 'email');
  const step = typeof stage === 'string' ? stage : 'details';
  const signupId = typeof stage === 'object' ? stage.signupId : undefined;
  const [confirmNickname] = useState(Boolean(setupSubject && !pendingProfile));
  const [email, setEmail] = useState('');
  const [acceptedTermsVersion, setAcceptedTermsVersion] = useState<string>();
  const [openPolicy, setOpenPolicy] = useState<PolicyKind>();
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [passwordCount, setPasswordCount] = useState<number>();
  const [passwordRevealed, setPasswordRevealed] = useState(false);
  const [editedUsername, setEditedUsername] = useState(false);
  const [editedNickname, setEditedNickname] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ kind: 'setupFailed' } | { kind: 'form'; message: string }>();
  const [notice, setNotice] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const nicknameState = nicknameDetails(nickname);
  const nicknameTooLong = nicknameState.count > nicknameLimit;
  const usernameCount = [...username].length;
  const validUsernameLength = isUsernameLengthValid(usernameCount);
  const invalidUsernameLength = (editedUsername || Boolean(fieldErrors.username)) && !validUsernameLength;
  const invalidNicknameLength = (editedNickname || Boolean(fieldErrors.nickname))
    && (nicknameTooLong || (step === 'profile' && nicknameState.count === 0));
  const invalidNicknameStorage = editedNickname && nicknameState.overByteLimit;
  const invalidPasswordLength = passwordCount !== undefined && passwordCount < passwordMinimum;
  const screen = screens[step];
  const readingPolicy = openPolicy && policies[openPolicy];
  const incompatibleTerms = termsVersion != null && !terms;
  const blocked = step === 'email' && (termsVersion === undefined || incompatibleTerms);

  useLayoutEffect(() => {
    if (!setupSubject) return abandonSignup;
  }, [abandonSignup, setupSubject]);

  useLayoutEffect(() => {
    if (!busy && signupId && signupId !== auth.verifiedSignupId) onDismiss();
  }, [busy, signupId, auth.verifiedSignupId, onDismiss]);

  useEffect(() => {
    if (!getSignupTerms || step !== 'email') return;
    let active = true;
    getSignupTerms().then(
      (version) => { if (active) setTermsVersion(version); },
      () => { if (active) setError({ kind: 'form', message: termsChanged }); },
    );
    return () => { active = false; };
  }, [getSignupTerms, step]);

  useLayoutEffect(() => {
    if (readingPolicy) return;
    policyOpener.current?.focus();
    policyOpener.current = null;
  }, [readingPolicy]);

  function closePolicy() {
    setOpenPolicy(undefined);
  }

  function focusField(field: Field) {
    document.getElementById(formId + '-' + field)?.focus();
  }

  function showFieldError(field: Field, message: string) {
    setError(undefined);
    setFieldErrors({ [field]: message });
    focusField(field);
  }

  function clearFieldError(field: Field) {
    if (fieldErrors[field]) setFieldErrors((previous) => ({ ...previous, [field]: undefined }));
  }

  function fieldFeedback(field: Field, hint?: string, invalid = false) {
    return {
      id: formId + '-' + field,
      'aria-invalid': invalid || Boolean(fieldErrors[field]),
      'aria-describedby': [hint, fieldErrors[field] && formId + '-' + field + '-error'].filter(Boolean).join(' ') || undefined,
    };
  }

  function clearFeedback() {
    setError(undefined);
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
      if (key === 'termsChanged') {
        setAcceptedTermsVersion(undefined);
        if (terms) showFieldError('agreement', termsChanged);
        else setError({ kind: 'form', message: termsChanged });
      } else if (key === 'setupFailed') {
        setError({ kind: 'setupFailed' });
      } else if (fieldMessage) {
        showFieldError(fieldMessage.field, fieldMessage.text);
      } else setError({ kind: 'form', message: signupError(cause, fallback) });
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordRevealed(false);
    if (busy || readingPolicy || blocked) return;
    if (step === 'email') {
      const submittedEmail = email.trim();
      if (!submittedEmail || !emailInput.current?.validity.valid) return showFieldError('email', 'Enter a valid email address.');
      if (terms && acceptedTermsVersion !== terms.version) {
        return showFieldError('agreement', 'Agree to the Terms of Service to continue.');
      }
      void run(() => runAction({
        kind: 'sendCode',
        request: () => terms ? auth.beginSignup(submittedEmail, terms.version) : auth.beginSignup(submittedEmail),
        onComplete: () => {
          setEmail(submittedEmail);
          setCode('');
          setStep('code');
        },
      }), 'We couldn’t send a verification code. Please try again.');
    } else if (step === 'code') {
      if (!/^[0-9]{6}$/.test(code.trim())) return showFieldError('code', verificationError);
      let verifiedId: string;
      void run(() => runAction({
        kind: 'verifyCode',
        request: async () => { verifiedId = await auth.verifyEmailCode(code.trim()); },
        onComplete: () => setStep({ signupId: verifiedId }),
      }), 'We couldn’t verify this code. Please try again.');
    } else if (typeof stage === 'object') {
      const password = String(new FormData(event.currentTarget).get('password') ?? '');
      const submittedPasswordCount = countPasswordCharacters(password);
      setPasswordCount(submittedPasswordCount);
      const errors: Partial<Record<Field, string>> = {};
      if (!validUsernameLength) errors.username = usernameLengthError;
      else if (!isUsername(username)) errors.username = usernameFormatError;
      if (nicknameState.overByteLimit) errors.nickname = nicknameStorageError;
      else if (nicknameTooLong) errors.nickname = nicknameLengthError;
      if (submittedPasswordCount < passwordMinimum) errors.password = passwordMinimumMessage;
      if (Object.keys(errors).length > 0) {
        setError(undefined);
        setFieldErrors(errors);
        focusField(errors.username ? 'username' : errors.nickname ? 'nickname' : 'password');
        return;
      }
      void run(() => onSubmitProfile(nicknameState.nickname || username, {
        signupId: stage.signupId,
        username: username.toLowerCase(),
        password,
        onCreated: () => setStep('profile'),
      }), signupFailure);
    } else {
      let draft = pendingProfile;
      if (confirmNickname && setupSubject) {
        const issue = nicknameIssue(nicknameState);
        if (issue) {
          showFieldError('nickname', issue === 'required' ? 'Enter a Nickname.'
            : issue === 'bytes' ? nicknameStorageError : nicknameLengthError);
          return;
        }
        draft = { subject: setupSubject, nickname: nicknameState.nickname };
      }
      if (!draft) return;
      void run(() => onSubmitProfile(draft.nickname), profileErrors.retryFailed);
    }
  }

  const description = step === 'email' ? t('We’ll email you a verification code.')
    : step === 'code' ? (
      <span id={formId + '-destination'}><AccountEmailCopy template="Enter the code sent to {email}." email={email} /></span>
    )
    : step === 'profile' && (
      <span role={error?.kind === 'setupFailed' ? 'alert' : undefined}>
        {t(confirmNickname ? 'Save your Nickname to finish your RiichiMan profile.'
          : !setupSubject && busy ? 'Saving your account details…' : profileErrors.setupFailed)}
      </span>
    );
  const nicknameRule = step === 'details' ? 'Leave blank to use your Username as typed.' : nicknameHint;
  const nicknameRuleOrIssue = fieldErrors.nickname ? nicknameRule
    : invalidNicknameStorage ? nicknameStorageError
    : step === 'details' && invalidNicknameLength ? nicknameLengthError : nicknameRule;
  const describesNickname = formId + '-nickname-meta';
  const fieldErrorEntries = Object.entries(fieldErrors).filter(([, message]) => Boolean(message));
  const formError = incompatibleTerms ? termsChanged : error?.kind === 'form' ? error.message : '';

  return (
    <AccountDialog title={readingPolicy ? policyTitles[openPolicy] : screen.title}
      step={readingPolicy ? undefined : screen.step} description={readingPolicy ? undefined : description}
      busy={busy} onDismiss={onDismiss} onBack={readingPolicy ? closePolicy : undefined}
      focusKey={readingPolicy ? openPolicy : step} focusHeading={Boolean(readingPolicy) || (step === 'profile' && busy)}>
      <form className={step === 'profile' ? 'account-form account-setup-form' : 'account-form'}
        hidden={Boolean(readingPolicy)} onSubmit={submit} aria-busy={busy} noValidate>
        {step === 'email' && (
          <>
            <div className="account-field" key="email">
              <label htmlFor={formId + '-email'}>{t('Email address')}</label>
              <input ref={emailInput} {...fieldFeedback('email')} data-account-initial type="email" autoComplete="email"
                autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => {
                  setEmail(event.target.value);
                  clearFieldError('email');
                }} />
            </div>
            {terms && (
              <div className="signup-policies">
                <div className="signup-policy-links">
                  {policyOrder.map((policy) => (
                    <button key={policy} className="account-text-button" type="button" disabled={busy} onClick={(event) => {
                      policyOpener.current = event.currentTarget;
                      setOpenPolicy(policy);
                    }}>{t(policyTitles[policy])}</button>
                  ))}
                </div>
                <label className="signup-terms-agreement">
                  <input {...fieldFeedback('agreement')} type="checkbox" required disabled={busy}
                    checked={acceptedTermsVersion === terms.version} onChange={(event) => {
                      setAcceptedTermsVersion(event.target.checked ? terms.version : undefined);
                      clearFieldError('agreement');
                    }} />
                  {t('I agree to the Terms of Service')}
                </label>
              </div>
            )}
            <div id="clerk-captcha" />
          </>
        )}
        {step === 'code' && (
          <div className="account-field account-code" key="code">
            <label htmlFor={formId + '-code'}>{t('Verification code')}</label>
            <input ref={codeInput} {...fieldFeedback('code', formId + '-destination')} data-account-initial autoComplete="one-time-code"
              inputMode="numeric" maxLength={6} required value={code} onChange={(event) => {
                setCode(event.target.value);
                clearFieldError('code');
              }} />
          </div>
        )}
        {step === 'details' && (
          <div className="account-field">
            <label htmlFor={formId + '-username'}>{t('Username')}</label>
            <input {...fieldFeedback('username', formId + '-username-hint', invalidUsernameLength)} data-account-initial
              autoComplete="username" autoCapitalize="none" spellCheck={false} readOnly={busy} required
              value={username} onChange={(event) => {
                setUsername(event.target.value);
                setEditedUsername(true);
                clearFieldError('username');
              }} />
            <AccountFieldCount id={formId + '-username-hint'} hint={usernameHint} count={usernameCount} invalid={invalidUsernameLength} />
          </div>
        )}
        {(step === 'details' || (step === 'profile' && confirmNickname)) && (
          <div className="account-field">
            <label htmlFor={formId + '-nickname'}>
              {t('Nickname')}{step === 'details' && <> <span>{t('(optional)')}</span></>}
            </label>
            <input {...fieldFeedback('nickname', describesNickname, invalidNicknameLength || invalidNicknameStorage)}
              dir="auto" autoComplete="nickname"
              data-account-initial={step === 'profile' ? '' : undefined} readOnly={busy} required={step === 'profile'}
              value={nickname} onChange={(event) => {
                setNickname(event.target.value);
                setEditedNickname(true);
                clearFieldError('nickname');
              }} />
            <AccountFieldCount id={describesNickname} hint={nicknameRuleOrIssue} count={nicknameState.count} invalid={invalidNicknameLength} />
          </div>
        )}
        {step === 'details' && (
          <div className="account-field">
            <label htmlFor={formId + '-password'}>{t('Password')}</label>
            <AccountPasswordInput {...fieldFeedback('password', formId + '-password-hint', invalidPasswordLength)} name="password"
              passwordLabel="Password" revealed={passwordRevealed} onRevealChange={setPasswordRevealed}
              autoComplete="new-password" required readOnly={busy} onChange={(event) => {
                setPasswordCount(countPasswordCharacters(event.target.value));
                clearFieldError('password');
              }} />
            <AccountFieldCount id={formId + '-password-hint'} hint={passwordMinimumMessage} count={passwordCount ?? 0}
              invalid={invalidPasswordLength} />
          </div>
        )}
        {step === 'profile' ? (
          <>
            {(fieldErrorEntries.length > 0 || formError) && (
              <div className="account-feedback" data-kind="error" role="alert">
                {fieldErrorEntries.map(([field, message]) => <p key={field} id={formId + '-' + field + '-error'}>{t(message)}</p>)}
                {formError && <p>{t(formError)}</p>}
              </div>
            )}
            <div className="account-confirm-actions">
              <button className="account-secondary" type="button" disabled={busy} onClick={onDismiss}>
                {t(returnLabel)}
              </button>
              <button className="account-primary" type="submit" disabled={busy}
                data-account-initial={!busy && !confirmNickname ? '' : undefined}>
                {t(confirmNickname && !error ? 'Finish setup' : screen.submit)}
              </button>
            </div>
          </>
        ) : (
          <AccountFormActions busy={busy || blocked} submit={screen.submit} kind={fieldErrorEntries.length || formError ? 'error' : undefined}>
            {fieldErrorEntries.map(([field, message]) => <p key={field} id={formId + '-' + field + '-error'}>{t(message)}</p>)}
            {formError && <p>{t(formError)}</p>}
          </AccountFormActions>
        )}
      </form>
      {readingPolicy && (
        <div className="signup-policy-reader">
          <PolicyContent policy={readingPolicy} />
          <button className="account-secondary signup-policy-back" type="button" onClick={closePolicy}>
            {t('Back to sign-up')}
          </button>
        </div>
      )}
      {step === 'email' && !readingPolicy && (
        <div className="account-footer">
          {t('Already have an account?')}
          <button className="account-text-button" type="button" disabled={busy} onClick={onSignIn}>{t('Sign in')}</button>
        </div>
      )}
      {step === 'code' && (
        <>
          <div className="account-links">
            <button type="button" className="account-text-button" disabled={busy} onClick={() => {
              void run(() => runAction({
                kind: 'resendCode',
                request: () => auth.resendEmailCode(),
                onComplete: () => {
                  setCode('');
                  setNotice('Verification code resent.');
                  codeInput.current?.focus();
                },
              }), 'We couldn’t resend the verification code. Please try again.');
            }}>{t('Resend code')}</button>
            <button type="button" className="account-text-button" disabled={busy} onClick={() => {
              abandonSignup?.();
              clearFeedback();
              setAcceptedTermsVersion(undefined);
              if (getSignupTerms) setTermsVersion(undefined);
              setCode('');
              setNotice('');
              setStep('email');
            }}>{t('Change email')}</button>
          </div>
          <p className="account-notice" role="status">{notice && t(notice)}</p>
        </>
      )}
    </AccountDialog>
  );
}
