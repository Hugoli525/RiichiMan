import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../src/App';
import type { AccountAuth, AccountProfile } from '../../src/features/accounts/account-client';
import { publishedPolicies, signupTerms } from '../../src/features/policies/policy-publication';
import { policyFixtures } from '../site-policy-fixtures';

const fixtureParams = new URLSearchParams(window.location.search);

async function unexpectedAuthRequest(): Promise<never> {
  throw new Error('This auth action is outside the Account browser fixture.');
}

const guestAuth: AccountAuth = {
  status: 'guest',
  getSignupTerms: async () => fixtureParams.get('signup-terms') === 'ready' && publication === 'both'
    ? signupTerms(publishedPolicies)?.version ?? null : null,
  signInWithPassword: fixtureParams.has('pending-sign-in')
    ? () => new Promise<void>(() => {})
    : unexpectedAuthRequest,
  signOut: unexpectedAuthRequest,
  async beginSignup() {
    if (!fixtureParams.has('signup-challenge')) return;
    // Clerk renders its verification dialog outside the app's native dialog.
    const challenge = document.createElement('div');
    challenge.className = 'cl-modalContent';
    challenge.setAttribute('role', 'dialog');
    challenge.style.cssText = 'position: fixed; inset: 0; display: grid; place-items: center';
    const confirm = document.createElement('button');
    confirm.textContent = 'Confirm verification';
    challenge.append(confirm);
    document.body.append(challenge);
    await new Promise<void>(resolve => { confirm.onclick = () => resolve(); });
    challenge.remove();
  },
  verifyEmailCode: unexpectedAuthRequest,
  resendEmailCode: unexpectedAuthRequest,
  finishSignup: unexpectedAuthRequest,
  getToken: async () => null,
};

const initiallySignedIn = fixtureParams.get('account') === 'signed-in';
const publication = fixtureParams.get('published');
const policies = publication === 'both' ? undefined : {
  privacy: publication === 'privacy' ? policyFixtures.privacy : undefined,
  terms: publication === 'terms' ? policyFixtures.terms : undefined,
};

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
  const [verifiedSignupId, setVerifiedSignupId] = useState<string>();
  const accountAuth: AccountAuth = signedIn ? {
    ...guestAuth,
    status: 'signedIn',
    subject: 'browser-fixture-player',
    getToken: async () => 'browser-fixture-session',
    async signOut() {
      setSignedIn(false);
    },
    changePassword: unexpectedAuthRequest,
    passwordRecovery: () => ({
      requestCode: unexpectedAuthRequest,
      resendCode: unexpectedAuthRequest,
      verifyCode: unexpectedAuthRequest,
      finish: unexpectedAuthRequest,
    }),
  } : {
    ...guestAuth,
    verifiedSignupId,
    async verifyEmailCode() {
      setVerifiedSignupId('sua_fixture');
      return 'sua_fixture';
    },
  };

  return <App accountAuth={accountAuth} policies={policies} />;
}

const policy = fixtureParams.get('policy');
window.history.replaceState(null, '', policy ? `/?policy=${encodeURIComponent(policy)}` : '/');
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AccountFixture />
  </StrictMode>,
);
