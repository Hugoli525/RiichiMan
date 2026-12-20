import { useState } from 'react';
import { useLanguage } from '../../i18n/language';

export default function AccountFieldCount({ id, hint, count, invalid }: {
  id: string;
  hint: string;
  count: number;
  invalid: boolean;
}) {
  const { t } = useLanguage();
  const [lengthFeedback, setLengthFeedback] = useState({ invalid, changed: false });
  if (lengthFeedback.invalid !== invalid) setLengthFeedback({ invalid, changed: true });

  return (
    <>
      <div id={id} className="account-field-meta">
        <small>{t(hint)}</small>
        <small className="account-count" data-length-invalid={invalid || undefined}>
          {t(count === 1 ? '{count} character' : '{count} characters', { count })}
        </small>
      </div>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {lengthFeedback.changed && t(invalid
          ? 'Character count is outside the allowed range.'
          : 'Character count is within the allowed range.')}
      </span>
    </>
  );
}
