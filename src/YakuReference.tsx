import TileFace from './TileFace';
import YakuName from './YakuName';
import { useLanguage } from './language';
import { yakuSections, type YakuReferenceEntry } from './mahjong/yakuReference';
import './yaku-reference.css';

function YakuExample({ example }: { example: YakuReferenceEntry['example'] }) {
  const { language, t } = useLanguage();
  if (!example.hand) {
    return (
      <div className="yaku-example">
        <p className="yaku-example-label">{t('Example play')}</p>
        <p>{example.note[language]}</p>
      </div>
    );
  }

  return (
    <figure className="yaku-example">
      <figcaption className="yaku-example-label">{t('Example hand')}</figcaption>
      <div className="yaku-example-hand">
        {example.hand.map((group, groupIndex) => (
          <div className="yaku-example-group" key={groupIndex}>
            <div className="yaku-example-tiles">
              {group.map((tile, tileIndex) => <TileFace key={tileIndex} tile={tile} decorative={false} />)}
            </div>
            {group.length === 4 && <span className="yaku-example-kan">{t('Declared kan')}</span>}
          </div>
        ))}
      </div>
      {example.note && <p>{example.note[language]}</p>}
    </figure>
  );
}

export default function YakuReference() {
  const { language, t } = useLanguage();
  const sections = yakuSections.map((section) => ({
    ...section,
    id: section.value === 'Yakuman' ? 'yakuman' : `${section.value}-han`,
    label: section.value === 'Yakuman' ? t('Yakuman') : t('{count} han', { count: section.value }),
  }));

  return (
    <div className="yaku-reference">
      <section className="intro yaku-reference-intro">
        <h1>{t('Yaku')}</h1>
        <nav aria-label={t('Yaku by han')} className="yaku-section-links">
          {sections.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}</a>)}
        </nav>
      </section>

      {sections.map(({ id, label, value, entries }) => (
        <section className="yaku-section" key={id} aria-labelledby={id}>
          <h2 id={id}>{label}</h2>
          <ul className="yaku-entries" role="list">
            {entries.map(({ name, description, openHand, example }) => (
              <li className="yaku-entry" key={name}>
                <div className="yaku-entry-rule">
                  <h3><YakuName name={name} /></h3>
                  {openHand === 'closed-only' && <span className="yaku-open-rule">{t('Closed hand only')}</span>}
                  {openHand === 'reduced' && value !== 'Yakuman' && (
                    <span className="yaku-open-rule">{t('{value} han when open', { value: value - 1 })}</span>
                  )}
                  <p>{description[language]}</p>
                </div>
                <YakuExample example={example} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
