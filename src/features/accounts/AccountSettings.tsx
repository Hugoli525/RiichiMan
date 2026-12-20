import { useId, useRef, useState, type FormEvent } from 'react';
import {
  isUsername, isUsernameLengthValid, nicknameDetails, nicknameHint, nicknameIssue, nicknameLengthError, nicknameLimit, nicknameStorageError,
  usernameFormatError, usernameHint, usernameLengthError, usernameTakenError,
} from './account-policy';
import AccountDialog, { AccountFormActions } from './AccountDialog';
import AccountFieldCount from './AccountFieldCount';
import AccountPasswordChange from './AccountPasswordChange';
import { AccountSignOutForm } from './AccountSignOut';
import { useLanguage } from '../../i18n/language';
import { parseAccountProfile, readAccountProfile, updateAccountProfile, type AccountAuth, type AccountProfile } from './account-client';

interface SettingsProps {
  profile: AccountProfile;
  getToken: AccountAuth['getToken'];
  changePassword?: AccountAuth['changePassword'];
  onRecoverySignOut?(): Promise<void>;
  onProfileSaved(profile: AccountProfile): void;
  onDismiss(): void;
}

const nicknameErrors = {
  required: 'Enter a Nickname.',
  length: nicknameLengthError,
  bytes: nicknameStorageError,
};

const invalidNickname = 'Enter a Nickname of 1–32 characters within the 1,024-byte limit.';

interface SaveFeedback {
  kind?: 'success' | 'error';
  username?: string;
  nickname?: string;
  message?: string;
}

export default function AccountSettings({ profile, getToken, changePassword, onRecoverySignOut, onProfileSaved, onDismiss }: SettingsProps) {
  const { t } = useLanguage();
  const usernameId = useId();
  const nicknameId = useId();
  const countId = useId();
  const usernameErrorId = useId();
  const nicknameErrorId = useId();
  const usernameInput = useRef<HTMLInputElement>(null);
  const nicknameInput = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState(profile.username);
  const [editedUsername, setEditedUsername] = useState(false);
  const [nickname, setNickname] = useState(profile.nickname);
  const [editedNickname, setEditedNickname] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<SaveFeedback>();
  const [step, setStep] = useState<'profile' | 'password' | 'return' | 'confirmRecovery' | 'returnToPassword'>('profile');
  const [passwordChange, setPasswordChange] = useState<'idle' | 'submitting' | 'verifying'>('idle');
  const [passwordChanged, setPasswordChanged] = useState(false);
  const [recoverySignOutBusy, setRecoverySignOutBusy] = useState(false);
  const [recoverySignOutFailed, setRecoverySignOutFailed] = useState(false);
  const editingPassword = (step === 'password' || step === 'returnToPassword') && Boolean(changePassword);
  const confirmingRecovery = step === 'confirmRecovery';
  const usernameCount = [...username].length;
  const validUsernameLength = isUsernameLengthValid(usernameCount);
  const invalidUsernameLength = (editedUsername || Boolean(feedback?.username)) && !validUsernameLength;
  const details = nicknameDetails(nickname);
  const issue = nicknameIssue(details);
  const invalidNicknameLength = (editedNickname || Boolean(feedback?.nickname))
    && (details.count === 0 || details.count > nicknameLimit);
  const invalidNicknameStorage = editedNickname && details.overByteLimit;

  function showErrors(errors: Omit<SaveFeedback, 'kind'>) {
    setFeedback({ kind: 'error', ...errors });
    if (errors.username) usernameInput.current?.focus();
    else if (errors.nickname) nicknameInput.current?.focus();
  }

  async function submitRecoverySignOut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recoverySignOutBusy || !onRecoverySignOut) return;
    setRecoverySignOutFailed(false);
    setRecoverySignOutBusy(true);
    try {
      await onRecoverySignOut();
    } catch {
      setRecoverySignOutFailed(true);
      setRecoverySignOutBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setPasswordChanged(false);
    const candidate = username.toLowerCase();
    const editsUsername = candidate !== profile.username;
    const editsNickname = details.nickname !== profile.nickname;
    const usernameError = !validUsernameLength ? usernameLengthError
      : isUsername(username) ? undefined : usernameFormatError;
    const nicknameError = issue && nicknameErrors[issue];
    if (usernameError || (nicknameError && !editsUsername)) {
      showErrors({ username: usernameError, nickname: nicknameError });
      return;
    }
    if (!editsUsername && !editsNickname) {
      setUsername(profile.username);
      setNickname(profile.nickname);
      setFeedback({ message: 'Your account details are up to date.' });
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      const token = await getToken();
      if (!token) throw new Error('Session unavailable.');
      const changes: Partial<AccountProfile> = {};
      if (editsUsername) changes.username = candidate;
      if (editsNickname) changes.nickname = details.nickname;
      const response = await updateAccountProfile(token, changes);
      if (response.status === 422) {
        const rejected = await response.json() as { error?: string; fieldErrors?: Partial<AccountProfile> };
        const remoteUsernameError = rejected.fieldErrors?.username === 'usernameTaken' ? usernameTakenError
          : rejected.fieldErrors?.username === 'usernameInvalid' ? usernameFormatError : undefined;
        const remoteNicknameError = rejected.error === 'nicknameInvalid' || rejected.fieldErrors?.nickname === 'nicknameInvalid'
          ? invalidNickname : undefined;
        if (remoteUsernameError || remoteNicknameError || nicknameError) {
          showErrors({ username: remoteUsernameError, nickname: nicknameError ?? remoteNicknameError });
          return;
        }
      }
      if (response.status === 503 && editsUsername && editsNickname) {
        const partial = await response.json() as { error?: string; profile?: unknown };
        if (partial.error === 'nicknameUnavailableAfterUsernameSaved') {
          const confirmedProfile = parseAccountProfile(partial.profile);
          onProfileSaved(confirmedProfile);
          setUsername(confirmedProfile.username);
          showErrors({ message: 'Your Username was saved. We couldn’t save your Nickname right now. Please try again later.' });
          return;
        }
      }
      const confirmedProfile = await readAccountProfile(response);
      onProfileSaved(confirmedProfile);
      setUsername(confirmedProfile.username);
      setNickname(confirmedProfile.nickname);
      const message = editsUsername && editsNickname ? 'Username and Nickname updated.'
        : editsUsername ? 'Username updated.' : 'Nickname updated.';
      setFeedback({ kind: 'success', message });
    } catch {
      showErrors({ nickname: nicknameError, message: editsUsername ? 'We couldn’t save your Username right now. Please try again later.'
        : 'We couldn’t save your Nickname right now. Please try again later.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AccountDialog title={confirmingRecovery ? 'Reset your password?' : editingPassword ? 'Change password' : 'Account settings'}
      description={confirmingRecovery && t('To reset your password by email, you’ll sign out of this browser first.')} focusKey={step}
      busy={busy || recoverySignOutBusy || passwordChange !== 'idle'} suspended={passwordChange === 'verifying'} onDismiss={onDismiss}>
      {confirmingRecovery ? (
        <AccountSignOutForm busy={recoverySignOutBusy} failed={recoverySignOutFailed} submit="Sign out and continue" stretchSubmit
          onSubmit={submitRecoverySignOut} onCancel={() => setStep('returnToPassword')} />
      ) : editingPassword && changePassword ? (
        <AccountPasswordChange changePassword={changePassword} busy={passwordChange !== 'idle'}
          focusForgotPassword={step === 'returnToPassword'} onForgotPassword={onRecoverySignOut && (() => {
            setRecoverySignOutFailed(false);
            setStep('confirmRecovery');
          })}
          onStatusChange={setPasswordChange} onBack={() => setStep('return')} onChanged={() => {
            setPasswordChanged(true);
            setStep('return');
          }} />
      ) : (
        <>
          {passwordChanged && <p className="account-feedback account-password-status" data-kind="success" role="status">
            {t('Password changed.')}
          </p>}
          <form className="account-form" onSubmit={submit} aria-busy={busy}>
            <div className="account-field">
              <label htmlFor={usernameId}>{t('Username')}</label>
              <input id={usernameId} ref={usernameInput} data-account-initial={step === 'profile' ? '' : undefined}
                type="text" autoComplete="username" autoCapitalize="none"
                spellCheck={false} value={username} readOnly={busy} aria-required="true"
                aria-invalid={invalidUsernameLength || Boolean(feedback?.username)}
                aria-describedby={feedback?.username ? `${usernameId}-hint ${usernameErrorId}` : `${usernameId}-hint`}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setEditedUsername(true);
                  setFeedback((previous) => previous?.nickname ? { kind: 'error', nickname: previous.nickname } : undefined);
                }} />
              <AccountFieldCount id={usernameId + '-hint'} hint={usernameHint} count={usernameCount} invalid={invalidUsernameLength} />
            </div>
            <div className="account-field">
              <label htmlFor={nicknameId}>{t('Nickname')}</label>
              <input id={nicknameId} ref={nicknameInput} type="text" autoComplete="nickname" dir="auto"
                value={nickname} readOnly={busy} aria-required="true"
                aria-invalid={Boolean(feedback?.nickname) || invalidNicknameLength || invalidNicknameStorage}
                aria-describedby={feedback?.nickname ? `${countId} ${nicknameErrorId}` : countId} onChange={(event) => {
                  setNickname(event.target.value);
                  setEditedNickname(true);
                  setFeedback((previous) => previous?.username ? { kind: 'error', username: previous.username } : undefined);
                }} />
              <AccountFieldCount id={countId} hint={invalidNicknameStorage && !feedback?.nickname ? nicknameStorageError : nicknameHint}
                count={details.count} invalid={invalidNicknameLength} />
            </div>
            <AccountFormActions busy={busy} submit="Save changes" kind={feedback?.kind}>
              {feedback?.username && <p id={usernameErrorId}>{t(feedback.username)}</p>}
              {feedback?.nickname && <p id={nicknameErrorId}>{t(feedback.nickname)}</p>}
              {feedback?.message && <p>{t(feedback.message)}</p>}
            </AccountFormActions>
          </form>
          {changePassword && <div className="account-footer account-password-entry">
            <button className="account-text-button" type="button" disabled={busy}
              data-account-initial={step === 'return' ? '' : undefined} onClick={() => {
                setPasswordChanged(false);
                setStep('password');
              }}>{t('Change password')}</button>
          </div>}
        </>
      )}
    </AccountDialog>
  );
}
