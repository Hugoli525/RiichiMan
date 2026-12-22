import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../src/App';
import type { AccountAuth, AccountProfile } from '../../src/features/accounts/account-client';

async function unexpectedAuthRequest(): Promise<never> {
  throw new Error('This auth action is outside the Account browser fixture.');
}

const guestAuth: AccountAuth = {
  status: 'guest',
  signInWithPassword: unexpectedAuthRequest,
  signOut: unexpectedAuthRequest,
  async beginSignup() {},
  verifyEmailCode: unexpectedAuthRequest,
  resendEmailCode: unexpectedAuthRequest,
  finishSignup: unexpectedAuthRequest,
  getToken: async () => null,
};

const initiallySignedIn = new URLSearchParams(window.location.search).get('account') === 'signed-in';

if (initiallySignedIn) {
  const profile: AccountProfile = { username: 'fixture_player', nickname: 'Fixture Player' };
  const fetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (input === '/api/account/profile' && (init?.method ?? 'GET') === 'GET') {
      return Response.json(profile);
    }
    return fetch(input, init);
  };
}

function AccountFixture() {
  const [signedIn, setSignedIn] = useState(initiallySignedIn);
  const accountAuth: AccountAuth = signedIn ? {
    ...guestAuth,
    status: 'signedIn',
    subject: 'browser-fixture-player',
    getToken: async () => 'browser-fixture-session',
    async signOut() {
      setSignedIn(false);
    },
    changePassword: unexpectedAuthRequest,
    passwordRecovery: {
      requestCode: unexpectedAuthRequest,
      resendCode: unexpectedAuthRequest,
      verifyCode: unexpectedAuthRequest,
      finish: unexpectedAuthRequest,
    },
  } : guestAuth;

  return <App accountAuth={accountAuth} />;
}

window.history.replaceState(null, '', '/');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccountFixture />
  </StrictMode>,
);
