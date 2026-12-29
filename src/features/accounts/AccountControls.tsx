import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLanguage } from '../../i18n/language';
import AccountDialog from './AccountDialog';
import AccountSettings from './AccountSettings';
import AccountSignIn, { signInError } from './AccountSignIn';
import AccountSignOut, { signOutError } from './AccountSignOut';
import AccountSignup, { retryFailure, setupFailure, signupError, type SignupCredentials } from './AccountSignup';
import { nicknameInitial } from './account-policy';
import { clearProfileDraft, readProfileDraft, storeProfileDraft, type PendingAccountProfile } from './account-profile-draft';
import { readAccountProfile, requestAccountProfile, type AccountAuth, type AccountProfile } from './account-client';
import './accounts.css';

const setupProgress = 'Saving your account details…';
const checkingSignup = 'Checking sign-up…';

type SettingsDialog = {
  settingsSubject: string;
  recoverySignOut?: AccountProfile;
};
type Dialog = 'signIn' | 'signUp' | 'resumeSignup' | 'leaveSignup' | 'setup' | 'signOut' | 'passwordReset' | SettingsDialog;

interface PendingAction {
  departed: boolean;
  expectedSession?: string | null;
  sessionChanged?(): void;
}

export type RunAccountAction = (options: {
  progress: string;
  request(expectSession: (id: string | null) => void, isCurrent: () => boolean): Promise<string | void>;
  failure(cause: unknown): string;
  onComplete?(): void;
  onDeparted?(): string | void;
}) => Promise<void>;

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
  const previousSession = useRef<string | null | undefined>(undefined);
  const activeAction = useRef<PendingAction | null>(null);
  const [progress, setProgress] = useState('');
  const [previousPath, setPreviousPath] = useState(pathname);
  const control = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const setupDescriptionId = useId();
  const [pendingProfile, setPendingProfile] = useState<PendingAccountProfile | null>(null);
  const [savedProfile, setSavedProfile] = useState<{ subject: string; profile: AccountProfile } | null>(null);
  const [profileLookup, setProfileLookup] = useState<{ subject: string; status: 'missing' | 'unavailable' } | null>(null);
  const { status, subject, getToken, passwordRecovery } = auth;
  const session = status === 'guest' ? null : status === 'signedIn' ? auth.sessionId ?? subject : undefined;
  const canRecoverPassword = Boolean(passwordRecovery);
  const onCalculator = pathname === '/';
  const inSignupOrSetup = dialog === 'signUp' || dialog === 'resumeSignup' || dialog === 'setup' || progress === setupProgress;
  const settings = dialog && typeof dialog === 'object' ? dialog : null;
  const recoverySignOut = settings?.recoverySignOut;
  const profile = status === 'signedIn' && savedProfile?.subject === subject ? savedProfile?.profile : undefined;
  const settingsProfile = settings?.settingsSubject === subject && profile ? profile : recoverySignOut;
  const profileStatus = profileLookup?.subject === subject ? profileLookup?.status : undefined;
  const draft = subject ? (pendingProfile?.subject === subject ? pendingProfile : readProfileDraft(subject)) : null;
  const canRetrySetup = status === 'signedIn' && !profile &&
    (profileStatus === 'missing' || (profileStatus === 'unavailable' && Boolean(draft)));
  const canResumeSignup = status === 'guest' && Boolean(auth.verifiedSignupId);
  const setupNeeded = canRetrySetup || canResumeSignup;

  useLayoutEffect(() => {
    if (!open && progress === checkingSignup && activeAction.current) activeAction.current.departed = true;
  }, [open, progress]);

  useLayoutEffect(() => {
    if (!canResumeSignup && !progress && (dialog === 'resumeSignup' || dialog === 'leaveSignup')) {
      setDialog(null);
    }
  }, [canResumeSignup, dialog, progress]);

  // Unmount the modal in the navigation commit so it cannot block focus on the new tool.
  if (previousPath !== pathname) {
    setPreviousPath(pathname);
    setOpen(false);
    setDialog(null);
  }

  useLayoutEffect(() => {
    // A later return to this route cannot restore the original dialog.
    if (activeAction.current) activeAction.current.departed = true;
    resumeAfterSignIn.current = false;
    returnFocus.current = false;
    returnToSignOut.current = false;
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !control.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  useLayoutEffect(() => {
    if (session === undefined || session === previousSession.current) return;
    const previous = previousSession.current;
    previousSession.current = session;
    if (previous === undefined) return;
    const action = activeAction.current;
    const expected = action?.expectedSession === session;
    const signedOut = session === null && expected;
    const recovering = previous === null && (resumeAfterSignIn.current || dialog === 'passwordReset');
    if (!expected && !recovering) {
      activeAction.current = null;
      setProgress('');
      if (session !== null) {
        setSavedProfile(null);
        setProfileLookup(null);
      }
      resumeAfterSignIn.current = false;
      returnToSignOut.current = false;
      if (open) trigger.current?.focus({ preventScroll: true });
      setOpen(false);
      setDialog(null);
      onNotice('');
    }
    if (session === null) {
      setSavedProfile(null);
      setProfileLookup(null);
      if (!signedOut) {
        setExpired(true);
        onNotice(onCalculator ? 'Your session ended. You can keep using the calculator.' : 'Your session ended. You can keep using this tool.');
      }
    } else setExpired(false);
    action?.sessionChanged?.();
  }, [session, subject, savedProfile, dialog, open, onCalculator, onNotice]);

  useEffect(() => {
    setDialog((current) => {
      if (status !== 'signedIn' && current === 'setup') return null;
      if (current && typeof current === 'object') {
        // Keep the confirmation mounted if Clerk reports Guest before sign-out finishes.
        if (current.recoverySignOut && status !== 'signedIn') return current;
        if (status !== 'signedIn' || current.settingsSubject !== subject) return null;
      }
      return current;
    });
  }, [status, subject, recoverySignOut]);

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

  const runAction: RunAccountAction = async ({ request, progress, failure, onComplete, onDeparted }) => {
    if (activeAction.current) return;
    const action: PendingAction = { departed: false };
    activeAction.current = action;
    setProgress(progress);
    const isCurrent = () => activeAction.current === action;
    let message: string | void;
    try {
      message = await request((id) => {
        if (!isCurrent()) throw new Error('Account action superseded.');
        action.expectedSession = id;
      }, isCurrent);
    } catch (cause) {
      if (!isCurrent()) return;
      activeAction.current = null;
      setProgress('');
      if (!action.departed) throw cause;
      const error = failure(cause);
      if (error) onNotice(error);
      return;
    }
    // Clerk can publish the session before or after the request resolves.
    if (!isCurrent()) return;
    if (action.expectedSession !== undefined && previousSession.current !== action.expectedSession) {
      await new Promise<void>((resolve) => { action.sessionChanged = resolve; });
    }
    if (!isCurrent()) return;
    activeAction.current = null;
    setProgress('');
    if (action.departed && onDeparted) message = onDeparted();
    if (message) onNotice(message);
    if (!action.departed) onComplete?.();
  };

  function resumeSignup() {
    const id = auth.verifiedSignupId;
    if (!id) return;
    let resumable = false;
    void runAction({
      progress: checkingSignup,
      request: async () => { resumable = await auth.recheckSignup?.(id) ?? true; },
      failure: () => '',
      onComplete: () => { if (resumable) showDialog('resumeSignup'); },
    });
  }

  function saveSetup(nickname: string, credentials?: SignupCredentials) {
    let profileError = credentials ? setupFailure : retryFailure;
    return runAction({
      progress: setupProgress,
      request: async (expectSession, isCurrent) => {
        const session = credentials
          ? await auth.finishSignup(credentials.username, credentials.password, expectSession, credentials.signupId)
          : undefined;
        const accountSubject = session?.subject ?? subject;
        if (!isCurrent() || !accountSubject) return;
        const nextDraft = { subject: accountSubject, nickname };
        setPendingProfile(nextDraft);
        storeProfileDraft(nextDraft);
        credentials?.onCreated();
        try {
          const token = session ? session.token : await getToken();
          if (!isCurrent()) return;
          if (!token) throw new Error('Session unavailable.');
          const nextProfile = await readAccountProfile(await requestAccountProfile(token, nickname));
          if (!isCurrent()) return;
          setSavedProfile({ profile: nextProfile, subject: accountSubject });
          setPendingProfile(null);
          clearProfileDraft(accountSubject);
          profileError = '';
        } catch {
          // Wait for the expected session even when profile saving fails.
        }
      },
      failure: signupError,
      onDeparted: () => profileError || 'Your account is ready.',
      onComplete: () => {
        if (profileError) throw new Error(profileError);
        onNotice('Your account is ready.');
        dismissDialog();
        setOpen(true);
      },
    });
  }

  function finishSignIn() {
    resumeAfterSignIn.current = true;
    dismissDialog();
    setOpen(true);
  }

  async function signOut(recoveryProfile?: AccountProfile) {
    if (settings && recoveryProfile) setDialog({ ...settings, recoverySignOut: recoveryProfile });
    try {
      await runAction({
        progress: 'Signing out…',
        request: async (expectSession) => {
          expectSession(null);
          await auth.signOut();
        },
        failure: () => signOutError,
        onDeparted: () => 'You’re signed out.',
        onComplete: () => {
          setExpired(false);
          if (recoveryProfile) {
            showDialog('passwordReset');
          } else {
            onNotice('You’re signed out.');
            dismissDialog();
            setOpen(true);
          }
        },
      });
    } catch (error) {
      if (recoveryProfile) setDialog(settings);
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
        data-signed-in={Boolean(profile)} data-setup-needed={setupNeeded}
        aria-describedby={setupNeeded ? setupDescriptionId : undefined}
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
      {setupNeeded && <span hidden id={setupDescriptionId}>{t('Account setup is incomplete.')}</span>}
      <section id={panelId} className="account-panel" aria-label={t('Account')} tabIndex={-1} hidden={!open}>
        {progress && <div className="account-panel-content account-guest">
          <h2>{t('Account')}</h2>
          <p role="status">{t(progress)}</p>
        </div>}
        {!progress && canResumeSignup && (
          <div className="account-panel-content account-guest">
            <h2>{t('Account')}</h2>
            <p>{t('Your email is verified. Finish setting up your account, or continue using the tools as a Guest.')}</p>
            <button className="account-primary" type="button" onClick={resumeSignup}>
              {t('Finish account setup')}
            </button>
            <button className="account-secondary" type="button" onClick={() => showDialog('leaveSignup')}>
              {t('Continue as Guest')}
            </button>
            <button className="account-secondary" type="button" onClick={() => showDialog('signIn')}>{t('Sign in')}</button>
          </div>
        )}
        {!progress && status === 'guest' && !canResumeSignup && (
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
        {!progress && status === 'loading' && <div className="account-panel-content account-guest">
          <h2>{t('Account')}</h2>
          <p role="status">{t('Loading Account…')}</p>
        </div>}
        {!progress && status === 'signedIn' && (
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
                {canRetrySetup && (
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
        <AccountSettings key={settings.settingsSubject} profile={settingsProfile} getToken={getToken} runAction={runAction}
          changePassword={auth.changePassword} onDismiss={dismissDialog}
          onRecoverySignOut={canRecoverPassword ? () => signOut(settingsProfile) : undefined}
          onProfileSaved={(nextProfile) => {
            const subject = settings.settingsSubject;
            setSavedProfile((previous) => previous?.subject === subject ? { subject, profile: nextProfile } : previous);
          }} />
      )}
      {dialog === 'leaveSignup' && auth.verifiedSignupId && (
        <AccountDialog title="Leave sign-up?" busy={false} onDismiss={() => {
          setOpen(true);
          dismissDialog();
        }} description={t('You can keep using RiichiMan as a Guest. If you sign up later, you’ll need to verify your email again with a new code.')}>
          <div className="account-confirm-actions">
            <button type="button" className="account-secondary" data-account-initial onClick={() => {
              setOpen(true);
              dismissDialog();
            }}>{t('Cancel')}</button>
            <button type="button" className="account-primary" onClick={() => {
              auth.leaveSignup?.(auth.verifiedSignupId!);
              dismissDialog();
            }}>{t('Continue as Guest')}</button>
          </div>
        </AccountDialog>
      )}
      {dialog === 'signOut' && (
        <AccountSignOut signOut={() => signOut()} onDismiss={() => {
          returnToSignOut.current = true;
          setOpen(true);
          dismissDialog();
        }} />
      )}
      {(dialog === 'signIn' || dialog === 'passwordReset') && (
        <AccountSignIn signIn={(identifier, password) => runAction({
          request: async (expectSession) => {
            await auth.signInWithPassword(identifier, password, expectSession);
            return 'You’re signed in.';
          },
          progress: 'Signing in…',
          failure: signInError,
          onComplete: finishSignIn,
        })}
          recovery={passwordRecovery} expired={expired}
          startInRecovery={dialog === 'passwordReset'}
          onCreateAccount={() => showDialog('signUp')}
          onDismiss={dismissDialog} onComplete={(message) => {
            onNotice(message);
            finishSignIn();
          }} />
      )}
      {(dialog === 'signUp' || dialog === 'resumeSignup' || (dialog === 'setup' && status === 'signedIn' && subject)) && (
        <AccountSignup key={dialog === 'setup' ? subject : 'signUp'} auth={auth} pendingProfile={draft} runAction={runAction}
          resumeSignupId={dialog === 'resumeSignup' ? auth.verifiedSignupId : undefined}
          returnLabel={onCalculator ? 'Back to calculator' : 'Return to the tool'}
          onSignIn={() => showDialog('signIn')}
          setupSubject={dialog === 'setup' ? subject : undefined} onSubmitProfile={saveSetup}
          onDismiss={dismissDialog} />
      )}
    </div>
  );
}
