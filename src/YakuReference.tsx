import TileFace from './TileFace';
import YakuName from './YakuName';
import { useLanguage } from './language';
import { yakuSections, type YakuReferenceEntry } from './mahjong/yakuReference';
import { formatMessage } from './messages';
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

  const { groups, winningTile } = example.hand;
  const note = example.note?.[language];
  return (
    <figure className="yaku-example">
      <figcaption className="yaku-example-label">{t('Example hand')}</figcaption>
      <div className="yaku-example-hand">
        {groups.map(({ kind, tiles }, groupIndex) => (
          <div className="yaku-example-group" key={groupIndex}>
            <div className="yaku-example-tiles">
              {tiles.map((tile, tileIndex) => <TileFace key={tileIndex} tile={tile} decorative={false} />)}
            </div>
            {kind === 'kan' && <span className="yaku-example-kan">{t('Declared kan')}</span>}
          </div>
        ))}
      </div>
      {note && <p>{formatMessage(note, winningTile ? { tile: t(winningTile.label) } : undefined)}</p>}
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

      {sections.map(({ id, label, entries }) => (
        <section className="yaku-section" key={id} aria-labelledby={id}>
          <h2 id={id}>{label}</h2>
          <ul className="yaku-entries" role="list">
            {entries.map(({ name, description, openHand, example }) => (
              <li className="yaku-entry" key={name}>
                <div className="yaku-entry-rule">
                  <h3><YakuName name={name} /></h3>
                  {openHand === 'closed-only' && <span className="yaku-open-rule">{t('Closed hand only')}</span>}
                  {typeof openHand === 'number' && (
                    <span className="yaku-open-rule">{t('{value} han when open', { value: openHand })}</span>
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
