import { ClerkProvider, useAuth, useClerk, useReverification, useSignIn, useSignUp } from '@clerk/react';
import { isClerkAPIResponseError, isReverificationCancelledError } from '@clerk/react/errors';
import { useSignIn as useRecoverySignIn } from '@clerk/react/legacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { LocalizedApp } from '../../App';
import { LanguageProvider, useLanguage } from '../../i18n/language';
import type { PublishedPolicies } from '../policies/policy-publication';
import { getSignupTerms, recordSignupTerms, type ChangePassword, type PasswordRecovery } from './account-client';
import { clerkEnglish, clerkTraditionalChinese } from './clerk-localization';

// With Clerk React 6.22.2, the Core 3 helper did not send a code after identifier-only sign-in on Development.
// Passing the strategy at creation lets Clerk prepare the recovery email factor.
const recoveryStrategy = 'reset_password_email_code';
const signupKey = 'riichiman:signup';

type SubmittedSignup = { id: string; unsaved?: boolean };

function readSignupId(submitted?: SubmittedSignup) {
  if (submitted?.unsaved) return submitted.id;
  try {
    return window.localStorage.getItem(signupKey)?.replace(/^checking:/, '') ?? undefined;
  } catch {
    return submitted?.id;
  }
}

type ClerkOperation = 'signIn' | 'signupEmail' | 'signupVerification' | 'signupDetails'
  | 'recoveryRequest' | 'recoveryVerification' | 'recoveryPassword' | 'changePassword';

type PasswordUpdateAttempt = Parameters<ChangePassword>[2] & {
  currentPassword: string;
  newPassword: string;
  sessionId: string;
};

function checkClerkError({ error }: { error: unknown }, operation: ClerkOperation) {
  if (!error) return;
  if (isClerkAPIResponseError(error)) {
    if (error.status === 429) throw new Error('rateLimited');
    for (const { code } of error.errors) {
      if (operation === 'signIn' && (code === 'form_identifier_not_found' ||
        code === 'form_password_incorrect' || code === 'form_identifier_invalid')) {
        throw new Error('invalidCredentials');
      }
      if (operation.startsWith('signup') &&
        (code === 'form_identifier_exists' || code.startsWith('form_identifier_exists__'))) {
        throw new Error(operation === 'signupDetails' ? 'usernameTaken' : 'emailUnavailable');
      }
      if ((operation === 'signupVerification' || operation === 'recoveryVerification') &&
        (code.startsWith('verification_') || code === 'form_code_incorrect')) {
        throw new Error('verificationInvalid');
      }
      if (operation === 'changePassword' && (code === 'form_password_incorrect' || code === 'form_password_validation_failed')) {
        throw new Error('currentPasswordIncorrect');
      }
      if ((operation === 'signupDetails' || operation === 'recoveryPassword' || operation === 'changePassword') &&
        code.startsWith('form_password_')) {
        throw new Error(code === 'form_password_pwned' || code === 'form_password_compromised'
          ? 'passwordCompromised' : 'passwordInvalid');
      }
      if (operation === 'signupDetails' && code.startsWith('form_username_')) throw new Error('usernameInvalid');
    }
  }
  throw error;
}

function createPasswordRecovery(clerk: ReturnType<typeof useClerk>,
  recovery: Extract<ReturnType<typeof useRecoverySignIn>, { isLoaded: true }>): PasswordRecovery {
  // Clerk's legacy resource can change in place. Keep the ID from this dialog's code request.
  let attempt: typeof recovery.signIn | null = null;
  let attemptId: string | undefined;
  let sessionId: string | null = null;
  function matches(current: typeof attempt) {
    return current && attemptId && current.id === attemptId && clerk.client?.signIn.id === attemptId;
  }

  return {
    async requestCode(email) {
      attempt = null;
      sessionId = null;
      const previousId = clerk.client?.signIn.id;
      try {
        const created = await recovery.signIn.create({ identifier: email, strategy: recoveryStrategy });
        attemptId = created.id;
        if (attemptId === previousId || !matches(created)) throw new Error('Recovery unavailable.');
        attempt = created;
      } catch (error) {
        if (isClerkAPIResponseError(error) && error.errors.some(({ code }) =>
          code === 'form_identifier_not_found' || code === 'form_identifier_invalid')) return;
        checkClerkError({ error }, 'recoveryRequest');
      }
    },
    async resendCode() {
      if (!attempt) return;
      if (!matches(attempt)) throw new Error('Recovery unavailable.');
      const factor = attempt.supportedFirstFactors?.find((factor) => factor.strategy === recoveryStrategy);
      if (!factor) throw new Error('Recovery email unavailable.');
      try {
        attempt = await attempt.prepareFirstFactor({ strategy: recoveryStrategy, emailAddressId: factor.emailAddressId });
      } catch (error) {
        checkClerkError({ error }, 'recoveryRequest');
      }
    },
    async verifyCode(code) {
      if (!attempt || !matches(attempt)) throw new Error('verificationInvalid');
      try {
        const verified = await attempt.attemptFirstFactor({ strategy: recoveryStrategy, code });
        if (verified.status !== 'needs_new_password' || !matches(verified)) throw new Error('verificationInvalid');
        attempt = verified;
      } catch (error) {
        checkClerkError({ error }, 'recoveryVerification');
      }
    },
    async finish(password, expectSession) {
      if (!sessionId) {
        if (!attempt || !matches(attempt) || attempt.status !== 'needs_new_password') {
          throw new Error('Recovery unavailable.');
        }
        try {
          attempt = await attempt.resetPassword({ password });
        } catch (error) {
          checkClerkError({ error }, 'recoveryPassword');
        }
        // Clerk clears the client's sign-in on completion. Keep the returned session for activation retries.
        if (attempt.id !== attemptId || attempt.status !== 'complete' || !attempt.createdSessionId) {
          throw new Error('Password reset is incomplete.');
        }
        sessionId = attempt.createdSessionId;
        attempt = null;
      }
      expectSession(sessionId);
      try {
        await recovery.setActive({ session: sessionId });
        sessionId = null;
      } catch {
        throw new Error('activationFailed');
      }
    },
  };
}

function ConnectedApp({ policies }: { policies?: PublishedPolicies }) {
  const signupTermsEnabled = import.meta.env.VITE_SIGNUP_TERMS_READY === 'true';
  const clerk = useClerk();
  const { isLoaded, isSignedIn, userId, sessionId } = useAuth();
  const getToken = useCallback(async () => {
    const session = clerk.session;
    return userId && session?.user.id === userId ? session.getToken() : null;
  }, [clerk, userId]);
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const recovery = useRecoverySignIn();
  const signupAttempt = useRef<{ id?: string; email: string; version?: string } | null>(null);
  const [verifiedSignupId, setVerifiedSignupId] = useState(readSignupId);
  const submittedSignup = useRef<SubmittedSignup | undefined>(verifiedSignupId ? { id: verifiedSignupId } : undefined);
  const abandonSignup = useCallback(() => { signupAttempt.current = null; }, []);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== signupKey && event.key !== null) return;
      const id = readSignupId();
      submittedSignup.current = id ? { id } : undefined;
      setVerifiedSignupId(undefined);
      if (!id || event.newValue?.startsWith('checking:')) return;
      void clerk.client?.reload().then(() => {
        if (readSignupId() === id) setVerifiedSignupId(id);
      }, () => {});
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [clerk]);

  const leaveSignup = useCallback((id: string) => {
    try {
      if (readSignupId() === id) window.localStorage.removeItem(signupKey);
    } catch {
      // Keep the current page usable when storage is unavailable.
    }
    if (submittedSignup.current?.id === id) submittedSignup.current = undefined;
    setVerifiedSignupId((current) => current === id ? undefined : current);
  }, []);

  useEffect(() => {
    if (!isSignedIn) return;
    const id = readSignupId(submittedSignup.current);
    if (id) leaveSignup(id);
    setVerifiedSignupId(undefined);
  }, [isSignedIn, leaveSignup]);

  function matchesSignup(id?: string) {
    return Boolean(id && id === signUp.id && id === clerk.client?.signUp.id && signUp.status === 'missing_requirements');
  }

  function verifiedSignup(id?: string) {
    return matchesSignup(id) && signUp.verifications.emailAddress.status === 'verified' &&
      signUp.missingFields.includes('username') && signUp.missingFields.includes('password') &&
      (signUp.abandonAt == null || signUp.abandonAt > Date.now());
  }

  async function recheckSignup(id: string) {
    const client = await clerk.client?.reload().catch(() => null);
    if (client && verifiedSignup(id) && readSignupId(submittedSignup.current) === id) return true;
    leaveSignup(id);
    return false;
  }

  function activePasswordChangeUser({ signal, sessionId }: PasswordUpdateAttempt) {
    signal.throwIfAborted();
    if (!clerk.user || clerk.session?.id !== sessionId || clerk.session.user.id !== clerk.user.id) {
      throw new Error('Session unavailable.');
    }
    return clerk.user;
  }

  const updatePassword = useReverification(async (reverification, attempt: PasswordUpdateAttempt) => {
    // Clerk has already saved the password. Navigation can abort the form before this callback runs.
    if (reverification?.passwordReset) return { id: userId };
    const user = activePasswordChangeUser(attempt);
    return user.updatePassword({
      currentPassword: attempt.currentPassword, newPassword: attempt.newPassword, signOutOfOtherSessions: true,
    });
  }, {
    passReverificationResult: true,
    prefill(attempt: PasswordUpdateAttempt) {
      activePasswordChangeUser(attempt);
      // Clerk's prompt is outside the native dialog's top layer. Suspend the Account dialog before Clerk opens it.
      attempt.onReverification();
      const { signal } = attempt;
      signal.addEventListener('abort', clerk.__internal_closeReverification, { once: true });
      return { passwordReset: { newPassword: attempt.newPassword, signOutOfOtherSessions: true } };
    },
  });

  return <LocalizedApp policies={policies} accountAuth={{
    status: !isLoaded ? 'loading' : isSignedIn ? 'signedIn' : 'guest',
    subject: userId ?? undefined,
    sessionId: sessionId ?? undefined,
    getSignupTerms: signupTermsEnabled ? getSignupTerms : undefined,
    abandonSignup,
    leaveSignup,
    recheckSignup,
    verifiedSignupId: !isSignedIn && verifiedSignup(verifiedSignupId) ? verifiedSignupId : undefined,
    getToken,
    async signInWithPassword(identifier, password, expectSession) {
      checkClerkError(await signIn.password({ identifier, password }), 'signIn');
      if (signIn.status !== 'complete' || !signIn.createdSessionId) throw new Error('Sign-in is incomplete.');
      expectSession(signIn.createdSessionId);
      const result = await signIn.finalize();
      if (result.error) throw result.error;
    },
    passwordRecovery: recovery.isLoaded ? () => createPasswordRecovery(clerk, recovery) : undefined,
    async signOut() {
      await clerk.signOut(() => {});
    },
    async changePassword(currentPassword, newPassword, options) {
      const session = clerk.session;
      if (!userId || session?.user.id !== userId) throw new Error('Session unavailable.');
      try {
        const result = await updatePassword({ ...options, currentPassword, newPassword, sessionId: session.id });
        if (result?.id !== userId) throw new Error('Password change is incomplete.');
        return 'changed';
      } catch (error) {
        if (error === options.signal.reason || isReverificationCancelledError(error)) return 'cancelled';
        checkClerkError({ error }, 'changePassword');
        throw error;
      } finally {
        options.signal.removeEventListener('abort', clerk.__internal_closeReverification);
      }
    },
    async beginSignup(email, acceptedTermsVersion) {
      let attempt = signupAttempt.current;
      if (!attempt?.version || !matchesSignup(attempt.id) || attempt.email !== email || attempt.version !== acceptedTermsVersion) {
        attempt = { email, version: acceptedTermsVersion };
        signupAttempt.current = attempt;
        if (signupTermsEnabled && await getSignupTerms() !== (acceptedTermsVersion ?? null)) {
          throw new Error('termsChanged');
        }
        if (signupAttempt.current !== attempt) return;
        const submitted = readSignupId(submittedSignup.current);
        if (submitted) leaveSignup(submitted);
        const previousId = clerk.client?.signUp.id;
        checkClerkError(await signUp.reset(), 'signupEmail');
        if (signupAttempt.current !== attempt) return;
        checkClerkError(await signUp.create({
          emailAddress: email,
          ...(acceptedTermsVersion ? { legalAccepted: true } : {}),
        }), 'signupEmail');
        if (signupAttempt.current !== attempt) return;
        if (signUp.requiredFields.includes('legal_accepted') !== Boolean(acceptedTermsVersion)) {
          throw new Error('termsChanged');
        }
        if (!signUp.id || signUp.id === previousId || !matchesSignup(signUp.id)) throw new Error('Sign-up unavailable.');
        if (acceptedTermsVersion && signUp.legalAcceptedAt == null) throw new Error('Clerk did not record Terms agreement.');
        attempt.id = signUp.id;
      }
      if (attempt.id && attempt.version) {
        const receipt = await recordSignupTerms(attempt.id, attempt.version);
        if (signupAttempt.current !== attempt) return;
        if (receipt.status === 409) throw new Error('termsChanged');
        if (receipt.status === 422) signupAttempt.current = null;
        if (!receipt.ok) throw new Error('Could not save the Terms agreement.');
      }
      if (!matchesSignup(attempt.id)) throw new Error('Sign-up unavailable.');
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupEmail');
    },
    async verifyEmailCode(code) {
      const id = signupAttempt.current?.id;
      if (!id || !matchesSignup(id)) throw new Error('verificationInvalid');
      // Record only the submitted attempt ID. Clerk must still confirm verification after a reload.
      submittedSignup.current = { id };
      try {
        window.localStorage.setItem(signupKey, 'checking:' + id);
      } catch {
        // A full browser store can still return an older ID or no ID at all.
        submittedSignup.current = { id, unsaved: true };
      }
      try {
        checkClerkError(await signUp.verifications.verifyEmailCode({ code }), 'signupVerification');
        if (!verifiedSignup(id) || readSignupId(submittedSignup.current) !== id) throw new Error('verificationInvalid');
      } catch (cause) {
        leaveSignup(id);
        throw cause;
      }
      try {
        window.localStorage.setItem(signupKey, id);
        submittedSignup.current = { id };
      } catch {
        // The current page still has the verified attempt in memory.
      }
      setVerifiedSignupId(id);
      return id;
    },
    async resendEmailCode() {
      if (!matchesSignup(signupAttempt.current?.id)) throw new Error('verificationInvalid');
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupVerification');
    },
    async finishSignup(username, password, expectSession, signupId) {
      if (!signupId || signupId !== verifiedSignupId || !await recheckSignup(signupId)) {
        throw new Error('Sign-up unavailable.');
      }
      checkClerkError(await signUp.update({ username, password }), 'signupDetails');
      // Clerk clears client.signUp on completion. The submitted resource retains the attempt and session.
      if (signUp.id !== signupId) throw new Error('Sign-up unavailable.');
      const subject = signUp.createdUserId;
      const sessionId = signUp.createdSessionId;
      if (signUp.status !== 'complete' || !subject || !sessionId) throw new Error('Signup is incomplete.');
      expectSession(sessionId);
      checkClerkError(await signUp.finalize(), 'signupDetails');
      const session = clerk.session;
      const token = session?.id === sessionId && session.user.id === subject ? await session.getToken().catch(() => null) : null;
      return { subject, token };
    },
  }} />;
}

interface ClerkAppProps {
  publishableKey: string;
  policies?: PublishedPolicies;
}

export default function ClerkAccountApp(props: ClerkAppProps) {
  return <LanguageProvider><LocalizedClerkProvider {...props} /></LanguageProvider>;
}

function LocalizedClerkProvider({ publishableKey, policies }: ClerkAppProps) {
  const { language } = useLanguage();
  return (
    <ClerkProvider publishableKey={publishableKey} localization={language === 'zh-Hant' ? clerkTraditionalChinese : clerkEnglish}>
      <ConnectedApp policies={policies} />
    </ClerkProvider>
  );
}
