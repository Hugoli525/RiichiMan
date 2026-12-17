import { useId, useRef, useState, type FormEvent } from 'react';
import {
  isUsername, nicknameDetails, nicknameIssue, nicknameLengthError, nicknameLimit, nicknameStorageError,
  usernameFormatError, usernameHint, usernameTakenError,
} from './account-policy';
import AccountDialog, { AccountFormActions } from './AccountDialog';
import { useLanguage } from '../../i18n/language';
import { parseAccountProfile, readAccountProfile, updateAccountProfile, type AccountAuth, type AccountProfile } from './account-client';

interface SettingsProps {
  profile: AccountProfile;
  getToken: AccountAuth['getToken'];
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

export default function AccountSettings({ profile, getToken, onProfileSaved, onDismiss }: SettingsProps) {
  const { t } = useLanguage();
  const usernameId = useId();
  const nicknameId = useId();
  const countId = useId();
  const usernameErrorId = useId();
  const nicknameErrorId = useId();
  const usernameInput = useRef<HTMLInputElement>(null);
  const nicknameInput = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState(profile.username);
  const [nickname, setNickname] = useState(profile.nickname);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<SaveFeedback>();
  const details = nicknameDetails(nickname);
  const issue = nicknameIssue(details);
  const overLimit = issue === 'length' || issue === 'bytes';

  function showErrors(errors: Omit<SaveFeedback, 'kind'>) {
    setFeedback({ kind: 'error', ...errors });
    if (errors.username) usernameInput.current?.focus();
    else if (errors.nickname) nicknameInput.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const candidate = username.toLowerCase();
    const editsUsername = candidate !== profile.username;
    const editsNickname = details.nickname !== profile.nickname;
    const usernameError = isUsername(username) ? undefined : usernameFormatError;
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
    <AccountDialog title="Account settings" busy={busy} onDismiss={onDismiss}>
      <form className="account-form" onSubmit={submit} aria-busy={busy}>
        <div className="account-field">
          <label htmlFor={usernameId}>{t('Username')}</label>
          <input id={usernameId} ref={usernameInput} data-account-initial type="text" autoComplete="username" autoCapitalize="none"
            spellCheck={false} value={username} readOnly={busy} aria-required="true"
            aria-invalid={Boolean(feedback?.username)}
            aria-describedby={feedback?.username ? `${usernameId}-hint ${usernameErrorId}` : `${usernameId}-hint`}
            onChange={(event) => {
              setUsername(event.target.value);
              setFeedback((previous) => previous?.nickname ? { kind: 'error', nickname: previous.nickname } : undefined);
            }} />
          <small id={usernameId + '-hint'}>{t(usernameHint)}</small>
        </div>
        <div className="account-field">
          <label htmlFor={nicknameId}>{t('Nickname')}</label>
          <input id={nicknameId} ref={nicknameInput} type="text" autoComplete="nickname" dir="auto"
            value={nickname} readOnly={busy} aria-required="true" aria-invalid={Boolean(feedback?.nickname) || overLimit}
            aria-describedby={feedback?.nickname ? `${countId} ${nicknameErrorId}` : countId} onChange={(event) => {
              setNickname(event.target.value);
              setFeedback((previous) => previous?.username ? { kind: 'error', username: previous.username } : undefined);
            }} />
          <div id={countId} className="account-field-meta">
            <small>{t('Your display name can use any writing system.')}</small>
            <small className="account-count" data-over-limit={overLimit}>
              {issue === 'length' ? t('Over {limit} characters', { limit: nicknameLimit })
                : t('{count} / {limit} characters', { count: details.count, limit: nicknameLimit })}
            </small>
          </div>
        </div>
        <AccountFormActions busy={busy} submit="Save changes" kind={feedback?.kind}>
          {feedback?.username && <p id={usernameErrorId}>{t(feedback.username)}</p>}
          {feedback?.nickname && <p id={nicknameErrorId}>{t(feedback.nickname)}</p>}
          {feedback?.message && <p>{t(feedback.message)}</p>}
        </AccountFormActions>
      </form>
    </AccountDialog>
  );
}
