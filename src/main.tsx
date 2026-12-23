import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ClerkAccountApp from './features/accounts/ClerkAccountApp';

const clerkKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const publishableKey = clerkKey?.startsWith('pk_live_') && window.location.origin !== 'https://riichiman.com'
  ? undefined
  : clerkKey;

const signupPolicyVariant = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('variant') : null;
const SignupPolicyPrototype = signupPolicyVariant === 'A' || signupPolicyVariant === 'B'
  ? React.lazy(() => import('./features/accounts/SignupPolicyPrototype'))
  : null;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {SignupPolicyPrototype ? <React.Suspense><SignupPolicyPrototype /></React.Suspense>
      : publishableKey ? <ClerkAccountApp publishableKey={publishableKey} /> : <App />}
  </React.StrictMode>,
);
