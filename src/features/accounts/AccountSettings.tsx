import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { nicknameDetails, nicknameIssue, nicknameLimit } from './account-policy';
import { useLanguage } from '../../i18n/language';
import { readAccountProfile, updateAccountProfile, type AccountAuth, type AccountProfile } from './account-client';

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

export default function AccountSettings({ profile, getToken, onProfileSaved, onDismiss }: SettingsProps) {
  const { t } = useLanguage();
  const titleId = useId();
  const nicknameId = useId();
  const countId = useId();
  const feedbackId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [nickname, setNickname] = useState(profile.nickname);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'nicknameError' | 'serviceError'; message: string }>();
  const details = nicknameDetails(nickname);
  const issue = nicknameIssue(details);
  const overLimit = issue === 'length' || issue === 'bytes';
  const isError = feedback && feedback.kind !== 'success';
  const nicknameInvalid = feedback?.kind === 'nicknameError';

  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    input.current?.focus();
    return () => {
      if (element?.open) element.close();
    };
  }, []);

  function dismiss() {
    if (busy) return;
    dialog.current?.close();
    onDismiss();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (issue) {
      setFeedback({ kind: 'nicknameError', message: nicknameErrors[issue] });
      input.current?.focus();
      return;
    }
    setBusy(true);
    setFeedback(undefined);
    try {
      const token = await getToken();
      if (!token) throw new Error('Session unavailable.');
      const response = await updateAccountProfile(token, { nickname: details.nickname });
      if (response.status === 422) {
        setFeedback({ kind: 'nicknameError', message: 'Enter a Nickname of 1–32 characters within the 1,024-byte limit.' });
        input.current?.focus();
        return;
      }
      const confirmedProfile = await readAccountProfile(response);
      onProfileSaved(confirmedProfile);
      setNickname(confirmedProfile.nickname);
      setFeedback({ kind: 'success', message: 'Nickname updated' });
    } catch {
      setFeedback({ kind: 'serviceError', message: 'We couldn’t save your Nickname right now. Please try again later.' });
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
            <input id={nicknameId} ref={input} type="text" autoComplete="nickname" dir="auto"
              value={nickname} readOnly={busy} aria-required="true" aria-invalid={nicknameInvalid || overLimit}
              aria-describedby={nicknameInvalid ? `${countId} ${feedbackId}` : countId} onChange={(event) => {
                setNickname(event.target.value);
                setFeedback(undefined);
              }} />
            <div className="account-field-meta">
              <small id={countId} className={overLimit ? 'account-error' : undefined}>
                {t('{count} / {limit} characters', { count: details.count, limit: nicknameLimit })}
              </small>
            </div>
          </div>
          {feedback && (
            <p id={feedbackId} className={isError ? 'account-error' : 'account-copy'}
              role={isError ? 'alert' : 'status'}>{t(feedback.message)}</p>
          )}
          <button className="account-primary" type="submit" disabled={busy}>{t('Save changes')}</button>
        </form>
      </div>
    </dialog>
  );
}
