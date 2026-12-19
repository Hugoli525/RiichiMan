import type { ComponentPropsWithRef } from 'react';
import { useLanguage } from '../../i18n/language';

const visibilityLabels = {
  Password: { show: 'Show password', hide: 'Hide password' },
  'Current password': { show: 'Show current password', hide: 'Hide current password' },
  'New password': { show: 'Show new password', hide: 'Hide new password' },
};

type Props = Omit<ComponentPropsWithRef<'input'>, 'type' | 'autoComplete'> & {
  autoComplete: 'current-password' | 'new-password';
  passwordLabel: keyof typeof visibilityLabels;
  revealed: boolean;
  onRevealChange(revealed: boolean): void;
};

export default function AccountPasswordInput({
  passwordLabel, revealed, onRevealChange, ...input
}: Props) {
  const { t } = useLanguage();
  const label = t(visibilityLabels[passwordLabel][revealed ? 'hide' : 'show']);

  return (
    <div className="account-password-input">
      <input {...input} type={revealed ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button className="account-password-toggle" type="button" aria-label={label} aria-controls={input.id}
        title={label} disabled={input.readOnly || input.disabled} onClick={() => onRevealChange(!revealed)}>
        <span className="account-password-eye">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none"
            stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
            <circle cx="12" cy="12" r="2.6" />
            {revealed && <><path className="account-password-eye-slash" d="m4 4 16 16" /><path d="m4 4 16 16" /></>}
          </svg>
        </span>
      </button>
    </div>
  );
}
