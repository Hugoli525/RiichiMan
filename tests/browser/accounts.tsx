import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../src/App';
import type { AccountAuth } from '../../src/features/accounts/account-client';

async function unexpectedAuthRequest(): Promise<never> {
  throw new Error('This browser fixture supports Guest dialogs and opening sign-up verification.');
}

const accountAuth: AccountAuth = {
  status: 'guest',
  signInWithPassword: unexpectedAuthRequest,
  signOut: unexpectedAuthRequest,
  async beginSignup() {},
  verifyEmailCode: unexpectedAuthRequest,
  resendEmailCode: unexpectedAuthRequest,
  finishSignup: unexpectedAuthRequest,
  getToken: async () => null,
};

window.history.replaceState(null, '', '/');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App accountAuth={accountAuth} />
  </StrictMode>,
);
