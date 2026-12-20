import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog from './AccountDialog';
import type { AccountAuth } from './account-client';

export function useAccountSignOut(signOut?: AccountAuth['signOut']) {
  const [attempt, setAttempt] = useState<'idle' | 'busy' | 'failed'>('idle');

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (attempt === 'busy' || !signOut) return;
    setAttempt('busy');
    try {
      // The caller leaves this screen on success. Password recovery also waits for Clerk's Guest state.
      await signOut();
    } catch {
      setAttempt('failed');
    }
  }

  return { busy: attempt === 'busy', failed: attempt === 'failed', confirm, reset: () => setAttempt('idle') };
}

export default function AccountSignOut({ signOut, onComplete, onDismiss }: {
  signOut: AccountAuth['signOut'];
  onComplete(): void;
  onDismiss(): void;
}) {
  const { t } = useLanguage();
  const { busy, failed, confirm } = useAccountSignOut(async () => {
    await signOut();
    onComplete();
  });

  return (
    <AccountDialog title="Sign out?" busy={busy} onDismiss={onDismiss}
      description={t('You can keep using RiichiMan as a Guest.')}>
      <AccountSignOutForm busy={busy} failed={failed} submit="Sign out" onSubmit={confirm} onCancel={onDismiss} />
    </AccountDialog>
  );
}

export function AccountSignOutForm({ busy, failed, submit, stretchSubmit, onSubmit, onCancel }: {
  busy: boolean;
  failed: boolean;
  submit: string;
  stretchSubmit?: boolean;
  onSubmit(event: FormEvent<HTMLFormElement>): void;
  onCancel(): void;
}) {
  const { t } = useLanguage();
  return (
    <form className="account-confirm-form" onSubmit={onSubmit} aria-busy={busy}>
      {failed && <p className="account-feedback" data-kind="error" role="alert">
        {t('We couldn’t sign you out. Please try again.')}
      </p>}
      <div className="account-confirm-actions" data-stretch-submit={stretchSubmit}>
        <button className="account-secondary" type="button" data-account-initial disabled={busy} onClick={onCancel}>
          {t('Cancel')}
        </button>
        <button className="account-primary" type="submit" disabled={busy}>{t(submit)}</button>
      </div>
    </form>
  );
}
