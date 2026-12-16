import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { isUsername, nicknameDetails, nicknameIssue, nicknameLimit } from './account-policy';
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
  length: 'Use 32 characters or fewer for your Nickname.',
  bytes: 'This Nickname exceeds the 1,024-byte limit.',
};

const invalidUsername = 'Use 4–32 English letters, digits, hyphens, or underscores.';
const invalidNickname = 'Enter a Nickname of 1–32 characters within the 1,024-byte limit.';

interface SaveFeedback {
  kind: 'success' | 'error';
  username?: string;
  nickname?: string;
  message?: string;
}

export default function AccountSettings({ profile, getToken, onProfileSaved, onDismiss }: SettingsProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const usernameId = useId();
  const nicknameId = useId();
  const countId = useId();
  const usernameErrorId = useId();
  const nicknameErrorId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const usernameInput = useRef<HTMLInputElement>(null);
  const nicknameInput = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState(profile.username);
  const [nickname, setNickname] = useState(profile.nickname);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<SaveFeedback>();
  const details = nicknameDetails(nickname);
  const issue = nicknameIssue(details);
  const overLimit = issue === 'length' || issue === 'bytes';

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    nicknameInput.current?.focus();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onDismiss();
  }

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
    const usernameError = isUsername(username) ? undefined : invalidUsername;
    const nicknameError = issue && nicknameErrors[issue];
    if (usernameError || (nicknameError && !editsUsername)) {
      showErrors({ username: usernameError, nickname: nicknameError });
      return;
    }
    if (!editsUsername && !editsNickname) {
      setUsername(profile.username);
      setNickname(profile.nickname);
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
        const remoteUsernameError = rejected.fieldErrors?.username === 'usernameTaken' ? 'This Username is already taken.'
          : rejected.fieldErrors?.username === 'usernameInvalid' ? invalidUsername : undefined;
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
      const message = editsUsername && editsNickname ? 'Username and Nickname updated'
        : editsUsername ? 'Username updated' : 'Nickname updated';
      setFeedback({ kind: 'success', message });
    } catch {
      showErrors({ nickname: nicknameError, message: editsUsername ? 'We couldn’t save your Username right now. Please try again later.'
        : 'We couldn’t save your Nickname right now. Please try again later.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="account-dialog" aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      dismiss();
    }}>
      <div className="account-flow">
        <div className="account-dialog-heading">
          <h2 id={titleId}>{t('Account settings')}</h2>
          <button type="button" className="account-close" aria-label={t('Close')} disabled={busy} onClick={dismiss}>
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <form className="account-form" onSubmit={submit} aria-busy={busy}>
          <div className="account-field">
            <label htmlFor={nicknameId}>{t('Nickname')}</label>
            <input id={nicknameId} ref={nicknameInput} type="text" autoComplete="nickname" dir="auto"
              value={nickname} readOnly={busy} aria-required="true" aria-invalid={Boolean(feedback?.nickname) || overLimit}
              aria-describedby={feedback?.nickname ? `${countId} ${nicknameErrorId}` : countId} onChange={(event) => {
                setNickname(event.target.value);
                setFeedback(undefined);
              }} />
            <div className="account-field-meta">
              <small id={countId} className={overLimit ? 'account-error' : undefined}>
                {t('{count} / {limit} characters', { count: details.count, limit: nicknameLimit })}
              </small>
            </div>
          </div>
          <div className="account-field">
            <label htmlFor={usernameId}>{t('Username')}</label>
            <input id={usernameId} ref={usernameInput} type="text" autoComplete="username" autoCapitalize="none"
              spellCheck={false} value={username} readOnly={busy} aria-required="true"
              aria-invalid={Boolean(feedback?.username)} aria-describedby={feedback?.username ? usernameErrorId : undefined}
              onChange={(event) => {
                setUsername(event.target.value);
                setFeedback(undefined);
              }} />
          </div>
          {feedback && (
            <div className={feedback.kind === 'error' ? 'account-error' : 'account-copy'}
              role={feedback.kind === 'error' ? 'alert' : 'status'}>
              {feedback.nickname && <div id={nicknameErrorId}>{t(feedback.nickname)}</div>}
              {feedback.username && <div id={usernameErrorId}>{t(feedback.username)}</div>}
              {feedback.message && <div>{t(feedback.message)}</div>}
            </div>
          )}
          <button className="account-primary" type="submit" disabled={busy}>{t('Save changes')}</button>
        </form>
      </div>
    </dialog>
  );
}
