import { ClerkProvider, useAuth, useClerk, useReverification, useSignIn, useSignUp } from '@clerk/react';
import { isClerkAPIResponseError, isReverificationCancelledError } from '@clerk/react/errors';
import { useSignIn as useRecoverySignIn } from '@clerk/react/legacy';
import { useCallback, useRef } from 'react';
import { LocalizedApp } from '../../App';
import { LanguageProvider, useLanguage } from '../../i18n/language';
import type { PublishedPolicies } from '../policies/policy-publication';
import { getSignupTerms, recordSignupTerms, type ChangePassword } from './account-client';
import { clerkEnglish, clerkTraditionalChinese } from './clerk-localization';

// With Clerk React 6.22.2, the Core 3 helper did not send a code after identifier-only sign-in on Development.
// Passing the strategy at creation lets Clerk prepare the recovery email factor.
const recoveryStrategy = 'reset_password_email_code';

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
  const recoveryAttempt = useRef<NonNullable<typeof recovery.signIn> | null>(null);
  const termsAttempt = useRef<{ id: string; email: string; version: string } | null>(null);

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
    getToken,
    async signInWithPassword(identifier, password, expectSession) {
      checkClerkError(await signIn.password({ identifier, password }), 'signIn');
      if (signIn.status !== 'complete' || !signIn.createdSessionId) throw new Error('Sign-in is incomplete.');
      expectSession(signIn.createdSessionId);
      const result = await signIn.finalize();
      if (result.error) throw result.error;
    },
    passwordRecovery: recovery.isLoaded ? {
      async requestCode(email) {
        recoveryAttempt.current = null;
        try {
          recoveryAttempt.current = await recovery.signIn.create({ identifier: email, strategy: recoveryStrategy });
        } catch (error) {
          if (isClerkAPIResponseError(error) && error.errors.some(({ code }) =>
            code === 'form_identifier_not_found' || code === 'form_identifier_invalid')) return;
          checkClerkError({ error }, 'recoveryRequest');
        }
      },
      async resendCode() {
        const attempt = recoveryAttempt.current;
        if (!attempt) return;
        const factor = attempt.supportedFirstFactors?.find((factor) => factor.strategy === recoveryStrategy);
        if (!factor) throw new Error('Recovery email unavailable.');
        try {
          recoveryAttempt.current = await attempt.prepareFirstFactor({
            strategy: recoveryStrategy, emailAddressId: factor.emailAddressId,
          });
        } catch (error) {
          checkClerkError({ error }, 'recoveryRequest');
        }
      },
      async verifyCode(code) {
        const attempt = recoveryAttempt.current;
        if (!attempt) throw new Error('verificationInvalid');
        try {
          const verified = await attempt.attemptFirstFactor({ strategy: recoveryStrategy, code });
          if (verified.status !== 'needs_new_password') throw new Error('verificationInvalid');
          recoveryAttempt.current = verified;
        } catch (error) {
          checkClerkError({ error }, 'recoveryVerification');
        }
      },
      async finish(password) {
        try {
          let attempt = recoveryAttempt.current;
          if (attempt?.status === 'needs_new_password') {
            attempt = await attempt.resetPassword({ password });
            recoveryAttempt.current = attempt;
          }
          if (attempt?.status !== 'complete' || !attempt.createdSessionId) throw new Error('Password reset is incomplete.');
          await recovery.setActive({ session: attempt.createdSessionId });
          recoveryAttempt.current = null;
        } catch (error) {
          checkClerkError({ error }, 'recoveryPassword');
        }
      },
    } : undefined,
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
      const previous = termsAttempt.current;
      if (!previous || previous.id !== signUp.id || previous.email !== email || previous.version !== acceptedTermsVersion) {
        if (signupTermsEnabled && await getSignupTerms() !== (acceptedTermsVersion ?? null)) {
          throw new Error('termsChanged');
        }
        termsAttempt.current = null;
        checkClerkError(await signUp.reset(), 'signupEmail');
        checkClerkError(await signUp.create({
          emailAddress: email,
          ...(acceptedTermsVersion ? { legalAccepted: true } : {}),
        }), 'signupEmail');
        if (signUp.requiredFields.includes('legal_accepted') !== Boolean(acceptedTermsVersion)) {
          throw new Error('termsChanged');
        }
        if (acceptedTermsVersion) {
          if (!signUp.id || signUp.legalAcceptedAt == null) throw new Error('Clerk did not record Terms agreement.');
          termsAttempt.current = { id: signUp.id, email, version: acceptedTermsVersion };
        }
      }
      if (termsAttempt.current) {
        const { id, version } = termsAttempt.current;
        const receipt = await recordSignupTerms(id, version);
        if (receipt.status === 409) throw new Error('termsChanged');
        if (receipt.status === 422) termsAttempt.current = null;
        if (!receipt.ok) throw new Error('Could not save the Terms agreement.');
      }
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupEmail');
    },
    async verifyEmailCode(code) {
      checkClerkError(await signUp.verifications.verifyEmailCode({ code }), 'signupVerification');
      if (signUp.verifications.emailAddress.status !== 'verified') throw new Error('verificationInvalid');
    },
    async resendEmailCode() {
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupVerification');
    },
    async finishSignup(username, password, expectSession) {
      checkClerkError(await signUp.update({ username, password }), 'signupDetails');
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
