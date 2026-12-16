import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ClerkAccountApp from './features/accounts/ClerkAccountApp';
import './styles.css';
import './features/score-calculator/score-calculator.css';

const clerkKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const publishableKey = clerkKey?.startsWith('pk_live_') && window.location.origin !== 'https://riichiman.com'
  ? undefined
  : clerkKey;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {publishableKey ? <ClerkAccountApp publishableKey={publishableKey} /> : <App />}
  </React.StrictMode>,
);
