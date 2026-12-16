import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountSettings from './AccountSettings';
import AccountSignIn from './AccountSignIn';
import AccountSignOut from './AccountSignOut';
import AccountSignup from './AccountSignup';
import { clearProfileDraft, readProfileDraft, storeProfileDraft, type PendingAccountProfile } from './account-profile-draft';
import { readAccountProfile, requestAccountProfile, type AccountAuth, type AccountProfile } from './account-client';
import './accounts.css';

type Dialog = 'signIn' | 'signUp' | 'setup' | 'signOut' | { settingsSubject: string };

export default function AccountControls({ auth }: { auth: AccountAuth }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const resumeAfterSignIn = useRef(false);
  const control = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [pendingProfile, setPendingProfile] = useState<PendingAccountProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<{ subject: string; profile: AccountProfile } | null>(null);
  const [profileLookup, setProfileLookup] = useState<{ subject: string; status: 'missing' | 'unavailable' } | null>(null);
  const { status, subject, getToken } = auth;
  const profile = status === 'signedIn' && savedProfile?.subject === subject ? savedProfile?.profile : undefined;
  const profileStatus = profileLookup?.subject === subject ? profileLookup?.status : undefined;
  const draft = subject ? (pendingProfile?.subject === subject ? pendingProfile : readProfileDraft(subject)) : null;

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
      if ((status === 'guest' && current === 'signOut') || (status !== 'signedIn' && current === 'setup')) return null;
      if (current && typeof current === 'object' &&
        (status !== 'signedIn' || current.settingsSubject !== subject)) return null;
      return current;
    });
  }, [status, subject]);

  useEffect(() => {
    if (!open) {
      resumeAfterSignIn.current = false;
      return;
    }
    if (status !== 'signedIn' || !subject) return;
    if (profile) {
      resumeAfterSignIn.current = false;
      return;
    }
    function offerSetupAfterSignIn() {
      if (!resumeAfterSignIn.current) return;
      resumeAfterSignIn.current = false;
      setOpen(false);
      setDialog('setup');
    }
    let active = true;
    setProfileLookup(null);
    async function loadProfile(accountSubject: string) {
      try {
        const token = await getToken();
        if (!token) throw new Error('Session unavailable.');
        const response = await requestAccountProfile(token);
        if (response.status === 404) {
          if (active) {
            setProfileLookup({ subject: accountSubject, status: 'missing' });
            offerSetupAfterSignIn();
          }
          return;
        }
        const fetchedProfile = await readAccountProfile(response);
        if (active) {
          clearProfileDraft(accountSubject);
          setPendingProfile((current) => current?.subject === accountSubject ? null : current);
          setSavedProfile({ subject: accountSubject, profile: fetchedProfile });
        }
      } catch {
        if (active) {
          resumeAfterSignIn.current = false;
          setProfileLookup({ subject: accountSubject, status: 'unavailable' });
        }
      }
    }
    void loadProfile(subject);
    return () => { active = false; };
  }, [open, status, subject, getToken, profile]);

  function showDialog(next: Dialog) {
    resumeAfterSignIn.current = false;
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
        ) : profileStatus === 'missing' || (profileStatus === 'unavailable' && draft) ? (
          <div className="account-panel-actions">
            <p role="status">{t(profileStatus === 'missing'
              ? 'Your Account profile is incomplete.' : 'Your Account profile is unavailable.')}</p>
            <button className="account-primary" type="button" onClick={() => showDialog('setup')}>
              {t(draft ? 'Retry setup' : 'Finish setup')}
            </button>
          </div>
        ) : (
          <p role="status">{t(profileStatus === 'unavailable' ? 'Your Account profile is unavailable.' : 'Loading Account…')}</p>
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
        <AccountSignIn signIn={auth.signInWithPassword} recovery={auth.passwordRecovery}
          onDismiss={dismissDialog} onComplete={() => {
            resumeAfterSignIn.current = true;
            dismissDialog();
            setOpen(true);
          }} />
      )}
      {(dialog === 'signUp' || (dialog === 'setup' && status === 'signedIn' && subject)) && (
        <AccountSignup key={dialog === 'setup' ? subject : 'signUp'} auth={auth} pendingProfile={draft}
          setupSubject={dialog === 'setup' ? subject : undefined} onPendingProfile={(nextDraft) => {
            setPendingProfile(nextDraft);
            storeProfileDraft(nextDraft);
          }}
          onDismiss={dismissDialog} onComplete={(nextProfile, accountSubject) => {
            setSavedProfile({ profile: nextProfile, subject: accountSubject });
            setPendingProfile(null);
            clearProfileDraft(accountSubject);
            dismissDialog();
            setOpen(true);
          }} />
      )}
    </div>
  );
}
