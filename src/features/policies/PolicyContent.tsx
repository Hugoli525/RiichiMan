import { useLanguage } from '../../i18n/language';
import type { PublishedPolicy } from './policy-publication';
import './policies.css';

export default function PolicyContent({ policy }: { policy: PublishedPolicy }) {
  const { language, t } = useLanguage();
  const effectiveDate = new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' })
    .format(new Date(`${policy.effectiveDate}T00:00:00Z`));

  return (
    <div className="policy-content">
      <p className="policy-version">
        {t('Version {version}', { version: policy.version })}
        {' · '}
        <time dateTime={policy.effectiveDate}>{t('Effective {date}', { date: effectiveDate })}</time>
      </p>
      {policy.sections[language].map(({ heading, paragraphs }) => (
        <section key={heading}>
          <h3>{heading}</h3>
          {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        </section>
      ))}
    </div>
  );
}
