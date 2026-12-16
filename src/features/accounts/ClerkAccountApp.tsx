import { ClerkProvider, useAuth, useClerk, useSignIn, useSignUp } from '@clerk/react';
import { isClerkAPIResponseError } from '@clerk/react/errors';
import { useCallback, useRef } from 'react';
import App from '../../App';

type SignupOperation = 'email' | 'verification' | 'details';

function checkError(result: { error: unknown }, operation: SignupOperation) {
  if (!result.error) return;
  if (isClerkAPIResponseError(result.error)) {
    if (result.error.status === 429) throw new Error('rateLimited');
    for (const { code } of result.error.errors) {
      if (code === 'form_identifier_exists' || code.startsWith('form_identifier_exists__')) {
        throw new Error(operation === 'details' ? 'usernameTaken' : 'emailUnavailable');
      }
      if (operation === 'verification' && (code.startsWith('verification_') || code === 'form_code_incorrect')) {
        throw new Error('verificationInvalid');
      }
      if (operation === 'details' && code.startsWith('form_password_')) throw new Error('passwordInvalid');
      if (operation === 'details' && code.startsWith('form_username_')) throw new Error('usernameInvalid');
    }
  }
  throw result.error;
}

function checkRecoveryError(result: { error: unknown }, operation: 'request' | 'verify' | 'password') {
  if (!result.error) return;
  if (isClerkAPIResponseError(result.error)) {
    if (result.error.status === 429) throw new Error('rateLimited');
    for (const { code } of result.error.errors) {
      if (operation === 'verify' && (code.startsWith('verification_') || code === 'form_code_incorrect')) {
        throw new Error('verificationInvalid');
      }
      if (operation === 'password' && code.startsWith('form_password_')) throw new Error('passwordInvalid');
    }
  }
  throw result.error;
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
  const canVerifyRecovery = useRef(false);

  return <App accountAuth={{
    status: !isLoaded ? 'loading' : isSignedIn ? 'signedIn' : 'guest',
    subject: userId ?? undefined,
    getToken,
    async signInWithPassword(identifier, password) {
      const { error } = await signIn.password({ identifier, password });
      if (isClerkAPIResponseError(error)) {
        if (error.status === 429) throw new Error('rateLimited');
        if (error.errors.some(({ code }) => code === 'form_identifier_not_found' ||
          code === 'form_password_incorrect' || code === 'form_identifier_invalid')) {
          throw new Error('invalidCredentials');
        }
      }
      if (error) throw error;
      if (signIn.status !== 'complete') throw new Error('Sign-in is incomplete.');
      const result = await signIn.finalize();
      if (result.error) throw result.error;
    },
    passwordRecovery: {
      async requestCode(email) {
        canVerifyRecovery.current = false;
        checkRecoveryError(await signIn.reset(), 'request');
        const result = await signIn.create({ identifier: email });
        if (isClerkAPIResponseError(result.error) && result.error.errors.some(({ code }) =>
          code === 'form_identifier_not_found' || code === 'form_identifier_invalid')) return;
        checkRecoveryError(result, 'request');
        checkRecoveryError(await signIn.resetPasswordEmailCode.sendCode(), 'request');
        canVerifyRecovery.current = true;
      },
      async resendCode() {
        if (canVerifyRecovery.current) {
          checkRecoveryError(await signIn.resetPasswordEmailCode.sendCode(), 'request');
        }
      },
      async verifyCode(code) {
        if (!canVerifyRecovery.current) throw new Error('verificationInvalid');
        checkRecoveryError(await signIn.resetPasswordEmailCode.verifyCode({ code }), 'verify');
        if (signIn.status !== 'needs_new_password') throw new Error('verificationInvalid');
        canVerifyRecovery.current = false;
      },
      async finish(password) {
        if (signIn.status === 'needs_new_password') {
          checkRecoveryError(await signIn.resetPasswordEmailCode.submitPassword({ password }), 'password');
        }
        if (signIn.status !== 'complete') throw new Error('Password reset is incomplete.');
        checkRecoveryError(await signIn.finalize(), 'password');
      },
    },
    async signOut() {
      await clerk.signOut(() => {});
    },
    async beginSignup(email) {
      checkError(await signUp.reset(), 'email');
      checkError(await signUp.create({ emailAddress: email }), 'email');
      checkError(await signUp.verifications.sendEmailCode(), 'email');
    },
    async verifyEmailCode(code) {
      checkError(await signUp.verifications.verifyEmailCode({ code }), 'verification');
      if (signUp.verifications.emailAddress.status !== 'verified') throw new Error('verificationInvalid');
    },
    async resendEmailCode() {
      checkError(await signUp.verifications.sendEmailCode(), 'verification');
    },
    async finishSignup(username, password) {
      checkError(await signUp.update({ username, password }), 'details');
      const subject = signUp.createdUserId;
      if (signUp.status !== 'complete' || !subject) throw new Error('Signup is incomplete.');
      checkError(await signUp.finalize(), 'details');
      const session = clerk.session;
      const token = session?.user.id === subject ? await session.getToken().catch(() => null) : null;
      return { subject, token };
    },
  }} />;
}

export default function ClerkAccountApp({ publishableKey }: { publishableKey: string }) {
  return <ClerkProvider publishableKey={publishableKey}><ConnectedApp /></ClerkProvider>;
}
