import { useLanguage } from '../../i18n/language';

export default function AccountFieldCount({ id, hint, count, invalid }: {
  id: string;
  hint: string;
  count: number;
  invalid: boolean;
}) {
  const { t } = useLanguage();
  return (
    <div id={id} className="account-field-meta">
      <small>{t(hint)}</small>
      <small className="account-count" data-length-invalid={invalid || undefined}>
        {t(count === 1 ? '{count} character' : '{count} characters', { count })}
      </small>
    </div>
  );
}
