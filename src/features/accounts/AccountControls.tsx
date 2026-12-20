import { useEffect, useId, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountSettings from './AccountSettings';
import AccountSignIn from './AccountSignIn';
import AccountSignOut from './AccountSignOut';
import AccountSignup from './AccountSignup';
import { nicknameInitial } from './account-policy';
import { clearProfileDraft, readProfileDraft, storeProfileDraft, type PendingAccountProfile } from './account-profile-draft';
import { readAccountProfile, requestAccountProfile, type AccountAuth, type AccountProfile } from './account-client';
import './accounts.css';

type SettingsDialog = {
  settingsSubject: string;
  recoverySignOut?: { profile: AccountProfile; status: 'pending' | 'complete' };
};
type Dialog = 'signIn' | 'signUp' | 'setup' | 'signOut' | 'passwordReset' | SettingsDialog;

export default function AccountControls({ auth, pathname, onNotice }: {
  auth: AccountAuth;
  pathname: string;
  onNotice(message: string): void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [expired, setExpired] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const signOutAction = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  const returnToSignOut = useRef(false);
  const resumeAfterSignIn = useRef(false);
  const previousSession = useRef<'guest' | 'signedIn' | undefined>(undefined);
  const previousPath = useRef(pathname);
  const intentionalSignOut = useRef(false);
  const control = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const [pendingProfile, setPendingProfile] = useState<PendingAccountProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<{ subject: string; profile: AccountProfile } | null>(null);
  const [profileLookup, setProfileLookup] = useState<{ subject: string; status: 'missing' | 'unavailable' } | null>(null);
  const { status, subject, getToken, passwordRecovery } = auth;
  const canRecoverPassword = Boolean(passwordRecovery);
  const onCalculator = pathname === '/';
  const inSignupOrSetup = dialog === 'signUp' || dialog === 'setup';
  const settings = dialog && typeof dialog === 'object' ? dialog : null;
  const recoverySignOut = settings?.recoverySignOut;
  const profile = status === 'signedIn' && savedProfile?.subject === subject ? savedProfile?.profile : undefined;
  const settingsProfile = settings?.settingsSubject === subject && profile ? profile : recoverySignOut?.profile;
  const profileStatus = profileLookup?.subject === subject ? profileLookup?.status : undefined;
  const draft = subject ? (pendingProfile?.subject === subject ? pendingProfile : readProfileDraft(subject)) : null;

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    returnFocus.current = false;
    returnToSignOut.current = false;
    setOpen(false);
    setDialog(null);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !control.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useEffect(() => {
    const signedOut = intentionalSignOut.current;
    if (status === 'guest' && previousSession.current !== 'guest') {
      setSavedProfile(null);
      setProfileLookup(null);
      if (previousSession.current === 'signedIn' && !signedOut) {
        setExpired(true);
        if (open) trigger.current?.focus({ preventScroll: true });
        setOpen(false);
        onNotice(onCalculator ? 'Your session ended. You can keep using the calculator.' : 'Your session ended. You can keep using this tool.');
      }
      intentionalSignOut.current = false;
    }
    if (status === 'signedIn' && previousSession.current !== 'signedIn') setExpired(false);
    if (status !== 'loading') previousSession.current = status;
    setDialog((current) => {
      if ((status === 'guest' && current === 'signOut' && !signedOut) || (status !== 'signedIn' && current === 'setup')) return null;
      if (current && typeof current === 'object') {
        if (current.recoverySignOut && status !== 'signedIn') {
          // Clerk can report Guest before or after signOut resolves. Keep the confirmation mounted until both happen.
          if (status === 'guest' && current.recoverySignOut.status === 'complete' && canRecoverPassword) return 'passwordReset';
          return current;
        }
        if (status !== 'signedIn' || current.settingsSubject !== subject) return null;
      }
      return current;
    });
  }, [status, subject, open, onCalculator, onNotice, recoverySignOut, canRecoverPassword]);

  useEffect(() => {
    if (status !== 'signedIn' || !subject || profile || inSignupOrSetup) return;
    let active = true;
    setProfileLookup(null);
    async function loadProfile(accountSubject: string) {
      try {
        const token = await getToken();
        if (!token) throw new Error('Session unavailable.');
        const response = await requestAccountProfile(token);
        if (response.status === 404) {
          if (active) setProfileLookup({ subject: accountSubject, status: 'missing' });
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
          setProfileLookup({ subject: accountSubject, status: 'unavailable' });
        }
      }
    }
    void loadProfile(subject);
    return () => { active = false; };
  }, [status, subject, getToken, profile, inSignupOrSetup, profileAttempt]);

  useEffect(() => {
    if (!resumeAfterSignIn.current) return;
    if (!open || profile || profileStatus) resumeAfterSignIn.current = false;
    if (open && profileStatus === 'missing') {
      onNotice('');
      setOpen(false);
      setDialog('setup');
    }
  }, [open, profile, profileStatus, onNotice]);

  function showDialog(next: Dialog) {
    resumeAfterSignIn.current = false;
    setOpen(false);
    setDialog(next);
  }

  function dismissDialog() {
    setDialog(null);
  }

  async function signOut() {
    intentionalSignOut.current = true;
    try {
      await auth.signOut();
    } catch (error) {
      intentionalSignOut.current = false;
      throw error;
    }
  }

  async function signOutForRecovery(settings: SettingsDialog, profile: AccountProfile) {
    const pending: SettingsDialog = { ...settings, recoverySignOut: { profile, status: 'pending' } };
    setDialog(pending);
    try {
      await signOut();
      setDialog((current) => current === pending ? { ...settings, recoverySignOut: { profile, status: 'complete' } } : current);
    } catch (error) {
      setDialog((current) => current === pending ? settings : current);
      throw error;
    }
  }

  useEffect(() => {
    if (dialog === null && returnFocus.current) {
      const nextFocus = returnToSignOut.current ? signOutAction.current ?? trigger.current : trigger.current;
      nextFocus?.focus({ preventScroll: true });
      returnToSignOut.current = false;
    }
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
        data-signed-in={Boolean(profile)}
        onClick={() => {
          if (!open && profileStatus) setProfileAttempt((attempt) => attempt + 1);
          setOpen(!open);
        }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor"
          strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="8" r="3.1" />
          <path d="M5.5 19v-1a4.8 4.8 0 0 1 4.8-4.8h3.4a4.8 4.8 0 0 1 4.8 4.8v1" />
        </svg>
      </button>
      <section id={panelId} className="account-panel" aria-label={t('Account')} tabIndex={-1} hidden={!open}>
        {status === 'guest' && (
          <div className="account-panel-content account-guest">
            <h2>{t('Account')}</h2>
            {expired ? <p className="account-notice">{t('Your session ended. Sign in again when you’re ready.')}</p>
              : <p>{t('Sign in or create an account.')}</p>}
            <button className="account-primary" type="button" onClick={() => showDialog('signIn')}>{t('Sign in')}</button>
            <button className="account-secondary" type="button" onClick={() => showDialog('signUp')}>
              {t('Create an account')}
            </button>
          </div>
        )}
        {status === 'loading' && <div className="account-panel-content account-guest">
          <h2>{t('Account')}</h2>
          <p role="status">{t('Loading Account…')}</p>
        </div>}
        {status === 'signedIn' && (
          <>
            {profile ? (
              <div className="account-panel-content">
                <div className="account-profile-head">
                  <span className="account-avatar" aria-hidden="true">{nicknameInitial(profile.nickname || profile.username)}</span>
                  <h2>{t('Account')}</h2>
                </div>
                <dl className="account-profile">
                  <div><dt>{t('Nickname')}</dt><dd><bdi>{profile.nickname}</bdi></dd></div>
                  <div><dt>{t('Username')}</dt><dd><bdi>{profile.username}</bdi></dd></div>
                </dl>
              </div>
            ) : (
              <div className="account-panel-content account-guest">
                <h2>{t('Account')}</h2>
                <p role="status">{t(profileStatus === 'missing' ? 'Your email is verified. Finish setting up your account.'
                  : profileStatus === 'unavailable' ? 'Your Account profile is unavailable.' : 'Loading Account…')}</p>
                {(profileStatus === 'missing' || (profileStatus === 'unavailable' && draft)) && (
                  <button className="account-primary" type="button" onClick={() => showDialog('setup')}>{t('Retry setup')}</button>
                )}
              </div>
            )}
            <div className="account-panel-actions">
              {profile && subject && (
                <button type="button" onClick={() => showDialog({ settingsSubject: subject })}>{t('Account settings')}</button>
              )}
              <button ref={signOutAction} type="button" onClick={() => showDialog('signOut')}>{t('Sign out')}</button>
            </div>
          </>
        )}
      </section>
      {settingsProfile && settings && (
        <AccountSettings key={settings.settingsSubject} profile={settingsProfile} getToken={getToken}
          changePassword={auth.changePassword} onDismiss={dismissDialog}
          onRecoverySignOut={canRecoverPassword ? () => signOutForRecovery(settings, settingsProfile) : undefined}
          onProfileSaved={(nextProfile) => {
            const subject = settings.settingsSubject;
            setSavedProfile((previous) => previous?.subject === subject ? { subject, profile: nextProfile } : previous);
          }} />
      )}
      {dialog === 'signOut' && (
        <AccountSignOut signOut={signOut} onDismiss={() => {
          returnToSignOut.current = true;
          setOpen(true);
          dismissDialog();
        }} onComplete={() => {
          setExpired(false);
          onNotice('You’re signed out.');
          dismissDialog();
          setOpen(true);
        }} />
      )}
      {(dialog === 'signIn' || dialog === 'passwordReset') && (
        <AccountSignIn signIn={auth.signInWithPassword} recovery={passwordRecovery} expired={expired}
          startInRecovery={dialog === 'passwordReset'}
          onCreateAccount={() => showDialog('signUp')}
          onDismiss={dismissDialog} onComplete={(message) => {
            onNotice(message);
            resumeAfterSignIn.current = true;
            dismissDialog();
            setOpen(true);
          }} />
      )}
      {(dialog === 'signUp' || (dialog === 'setup' && status === 'signedIn' && subject)) && (
        <AccountSignup key={dialog === 'setup' ? subject : 'signUp'} auth={auth} pendingProfile={draft}
          returnLabel={onCalculator ? 'Back to calculator' : 'Return to the tool'}
          onSignIn={() => showDialog('signIn')}
          setupSubject={dialog === 'setup' ? subject : undefined} onPendingProfile={(nextDraft) => {
            setPendingProfile(nextDraft);
            storeProfileDraft(nextDraft);
          }}
          onDismiss={dismissDialog} onComplete={(nextProfile, accountSubject) => {
            setSavedProfile({ profile: nextProfile, subject: accountSubject });
            setPendingProfile(null);
            clearProfileDraft(accountSubject);
            onNotice('Your account is ready.');
            dismissDialog();
            setOpen(true);
          }} />
      )}
    </div>
  );
}
