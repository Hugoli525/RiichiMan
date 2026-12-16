import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountSettings from './AccountSettings';
import AccountSignIn from './AccountSignIn';
import AccountSignOut from './AccountSignOut';
import AccountSignup, { type PendingAccountProfile } from './AccountSignup';
import { readAccountProfile, requestAccountProfile, type AccountAuth, type AccountProfile } from './account-client';
import './accounts.css';

type Dialog = 'signIn' | 'signUp' | 'signOut' | { settingsSubject: string };

export default function AccountControls({ auth }: { auth: AccountAuth }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const control = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [pendingProfile, setPendingProfile] = useState<PendingAccountProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<{ subject: string; profile: AccountProfile } | null>(null);
  const [profileStatus, setProfileStatus] = useState<'loading' | 'missing' | 'unavailable'>('loading');
  const { status, subject, getToken } = auth;
  const profile = status === 'signedIn' && savedProfile?.subject === subject ? savedProfile?.profile : undefined;
  const draft = pendingProfile?.subject === subject ? pendingProfile : null;

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !control.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    if (status === 'guest') setSavedProfile(null);
    setDialog((current) => {
      if (status === 'guest' && current === 'signOut') return null;
      if (current && typeof current === 'object' &&
        (status !== 'signedIn' || current.settingsSubject !== subject)) return null;
      return current;
    });
  }, [status, subject]);

  useEffect(() => {
    if (!open || status !== 'signedIn' || !subject || profile || draft) return;
    let active = true;
    setProfileStatus('loading');
    async function loadProfile(accountSubject: string) {
      try {
        const token = await getToken();
        if (!token) throw new Error('Session unavailable.');
        const response = await requestAccountProfile(token);
        if (response.status === 404) {
          if (active) setProfileStatus('missing');
          return;
        }
        const fetchedProfile = await readAccountProfile(response);
        if (active) setSavedProfile({ subject: accountSubject, profile: fetchedProfile });
      } catch {
        if (active) setProfileStatus('unavailable');
      }
    }
    void loadProfile(subject);
    return () => { active = false; };
  }, [open, status, subject, getToken, profile, draft]);

  function showDialog(next: Dialog) {
    setOpen(false);
    setDialog(next);
  }

  function dismissDialog() {
    setDialog(null);
  }

  useEffect(() => {
    if (dialog === null && returnFocus.current) trigger.current?.focus({ preventScroll: true });
    returnFocus.current = dialog !== null;
  }, [dialog]);

  return (
    <div ref={control} className="account-control"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}>
      <button ref={trigger} className="account-trigger" type="button"
        aria-label={t('Account')} aria-expanded={open} aria-controls={panelId}
        data-signed-in={status === 'signedIn'}
        onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
          strokeWidth="1.6" aria-hidden="true">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4.5 20v-1.5a7.5 7.5 0 0 1 15 0V20z" />
        </svg>
      </button>
      <section id={panelId} className="account-panel" aria-label={t('Account')} hidden={!open}>
        <h2>{t('Account')}</h2>
        {status === 'guest' && (
          <div className="account-panel-actions">
            <button className="account-primary" type="button" onClick={() => showDialog('signIn')}>{t('Sign in')}</button>
            <button className="account-secondary" type="button" onClick={() => showDialog('signUp')}>
              {t('Create an account')}
            </button>
          </div>
        )}
        {status === 'loading' && <p role="status">{t('Loading Account…')}</p>}
        {status === 'signedIn' && (profile && subject ? (
          <>
            <dl className="account-profile">
              <div><dt>{t('Nickname')}</dt><dd><bdi>{profile.nickname}</bdi></dd></div>
              <div><dt>{t('Username')}</dt><dd><bdi>{profile.username}</bdi></dd></div>
            </dl>
            <button className="account-text-button" type="button" onClick={() => showDialog({ settingsSubject: subject })}>
              {t('Account settings')}
            </button>
          </>
        ) : draft ? (
          <button className="account-primary" type="button" onClick={() => showDialog('signUp')}>{t('Retry setup')}</button>
        ) : (
          <p role="status">{t(profileStatus === 'loading' ? 'Loading Account…'
            : profileStatus === 'missing' ? 'Your Account profile is incomplete.' : 'Your Account profile is unavailable.')}</p>
        ))}
        {status === 'signedIn' && (
          <div className="account-panel-actions account-profile-actions">
            <button className="account-secondary" type="button" onClick={() => showDialog('signOut')}>
              {t('Sign out')}
            </button>
          </div>
        )}
      </section>
      {profile && subject && dialog && typeof dialog === 'object' && dialog.settingsSubject === subject && (
        <AccountSettings profile={profile} getToken={getToken} onDismiss={dismissDialog}
          onProfileSaved={(nextProfile) => {
            setSavedProfile((previous) => previous?.subject === subject ? { subject, profile: nextProfile } : previous);
          }} />
      )}
      {dialog === 'signOut' && (
        <AccountSignOut signOut={auth.signOut} onDismiss={dismissDialog} onComplete={dismissDialog} />
      )}
      {dialog === 'signIn' && (
        <AccountSignIn signIn={auth.signInWithPassword} recovery={auth.passwordRecovery} onDismiss={dismissDialog} onComplete={() => {
          dismissDialog();
          setOpen(true);
        }} />
      )}
      {dialog === 'signUp' && (
        <AccountSignup auth={auth} pendingProfile={draft} onPendingProfile={setPendingProfile}
          onDismiss={dismissDialog} onComplete={(nextProfile, accountSubject) => {
            setSavedProfile({ profile: nextProfile, subject: accountSubject });
            setPendingProfile(null);
            dismissDialog();
            setOpen(true);
          }} />
      )}
    </div>
  );
}
