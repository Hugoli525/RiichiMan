import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog from './AccountDialog';
import type { AccountAuth } from './account-client';

export default function AccountSignOut({ signOut, onComplete, onDismiss }: {
  signOut: AccountAuth['signOut'];
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFailed(false);
    setBusy(true);
    try {
      await signOut();
      onComplete();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountDialog title="Sign out?" busy={busy} onDismiss={onDismiss}
      description={t('You can keep using RiichiMan as a Guest.')}>
      <form className="account-confirm-form" onSubmit={confirm} aria-busy={busy}>
        {failed && <p className="account-feedback" data-kind="error" role="alert">
          {t('We couldn’t sign you out. Please try again.')}
        </p>}
        <div className="account-confirm-actions">
          <button className="account-secondary" type="button" data-account-initial disabled={busy} onClick={onDismiss}>
            {t('Cancel')}
          </button>
          <button className="account-primary" type="submit" disabled={busy}>{t('Sign out')}</button>
        </div>
      </form>
    </AccountDialog>
  );
}
