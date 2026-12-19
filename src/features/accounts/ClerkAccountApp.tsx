import { ClerkProvider, useAuth, useClerk, useSignIn, useSignUp } from '@clerk/react';
import { isClerkAPIResponseError } from '@clerk/react/errors';
import { useSignIn as useRecoverySignIn } from '@clerk/react/legacy';
import { useCallback, useRef } from 'react';
import App from '../../App';

// With Clerk React 6.22.2, the Core 3 helper did not send a code after identifier-only sign-in on Development.
// Passing the strategy at creation lets Clerk prepare the recovery email factor.
const recoveryStrategy = 'reset_password_email_code';

type ClerkOperation = 'signIn' | 'signupEmail' | 'signupVerification' | 'signupDetails'
  | 'recoveryRequest' | 'recoveryVerification' | 'recoveryPassword';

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
      if ((operation === 'signupDetails' || operation === 'recoveryPassword') && code.startsWith('form_password_')) {
        throw new Error(code === 'form_password_pwned' ? 'passwordCompromised' : 'passwordInvalid');
      }
      if (operation === 'signupDetails' && code.startsWith('form_username_')) throw new Error('usernameInvalid');
    }
  }
  throw error;
}

function ConnectedApp() {
  const clerk = useClerk();
  const { isLoaded, isSignedIn, userId } = useAuth();
  const getToken = useCallback(async () => {
    const session = clerk.session;
    return userId && session?.user.id === userId ? session.getToken() : null;
  }, [clerk, userId]);
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const recovery = useRecoverySignIn();
  const recoveryAttempt = useRef<NonNullable<typeof recovery.signIn> | null>(null);

  return <App accountAuth={{
    status: !isLoaded ? 'loading' : isSignedIn ? 'signedIn' : 'guest',
    subject: userId ?? undefined,
    getToken,
    async signInWithPassword(identifier, password) {
      checkClerkError(await signIn.password({ identifier, password }), 'signIn');
      if (signIn.status !== 'complete') throw new Error('Sign-in is incomplete.');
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
    async beginSignup(email) {
      checkClerkError(await signUp.reset(), 'signupEmail');
      checkClerkError(await signUp.create({ emailAddress: email }), 'signupEmail');
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupEmail');
    },
    async verifyEmailCode(code) {
      checkClerkError(await signUp.verifications.verifyEmailCode({ code }), 'signupVerification');
      if (signUp.verifications.emailAddress.status !== 'verified') throw new Error('verificationInvalid');
    },
    async resendEmailCode() {
      checkClerkError(await signUp.verifications.sendEmailCode(), 'signupVerification');
    },
    async finishSignup(username, password) {
      checkClerkError(await signUp.update({ username, password }), 'signupDetails');
      const subject = signUp.createdUserId;
      if (signUp.status !== 'complete' || !subject) throw new Error('Signup is incomplete.');
      checkClerkError(await signUp.finalize(), 'signupDetails');
      const session = clerk.session;
      const token = session?.user.id === subject ? await session.getToken().catch(() => null) : null;
      return { subject, token };
    },
  }} />;
}

export default function ClerkAccountApp({ publishableKey }: { publishableKey: string }) {
  return <ClerkProvider publishableKey={publishableKey}><ConnectedApp /></ClerkProvider>;
}
