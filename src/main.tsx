import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ClerkAccountApp from './features/accounts/ClerkAccountApp';
import './styles.css';
import './features/score-calculator/score-calculator.css';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {publishableKey ? <ClerkAccountApp publishableKey={publishableKey} /> : <App />}
  </React.StrictMode>,
);
