import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import TileFace from '../../ui/TileFace';
import YakuName from '../../ui/YakuName';
import { useLanguage } from '../../i18n/language';
import { yakuSections, type YakuReferenceEntry } from './yakuReferenceData';
import { formatMessage } from '../../i18n/messages';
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
  const referenceRef = useRef<HTMLDivElement>(null);
  const navigationRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState<string>();
  const sections = yakuSections.map((section) => ({
    ...section,
    id: section.value === 'Yakuman' ? 'yakuman' : `${section.value}-han`,
    label: section.value === 'Yakuman' ? t('Yakuman') : t('{count} han', { count: section.value }),
  }));

  useLayoutEffect(() => {
    const reference = referenceRef.current!;
    const navigation = navigationRef.current!;
    const headings = Array.from(reference.querySelectorAll<HTMLHeadingElement>('.yaku-section h2'));
    const scrollRoot = document.documentElement;
    let frame: number | undefined;
    let sectionTop = 0;

    function updateActiveSection() {
      frame = undefined;
      let current = headings[0]?.id;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > sectionTop + 1) break;
        current = heading.id;
      }
      if (scrollRoot.scrollTop > 0 && scrollRoot.scrollTop + scrollRoot.clientHeight >= scrollRoot.scrollHeight - 1) {
        current = headings.at(-1)?.id ?? current;
      }
      setActiveSection(current);
    }

    function scheduleUpdate() {
      frame ??= window.requestAnimationFrame(updateActiveSection);
    }

    function measureNavigation() {
      const height = navigation.getBoundingClientRect().height;
      const scrollPadding = Number.parseFloat(getComputedStyle(scrollRoot).scrollPaddingTop) || 0;
      sectionTop = scrollPadding + height;
      reference.style.setProperty('--han-navigation-height', `${height}px`);
      scheduleUpdate();
    }

    measureNavigation();
    const resizeObserver = new ResizeObserver(measureNavigation);
    resizeObserver.observe(navigation);
    resizeObserver.observe(reference);
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', measureNavigation);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', measureNavigation);
      if (frame !== undefined) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    const fragment = window.location.hash.slice(1);
    const heading = fragment && document.getElementById(fragment);
    if (!heading || !referenceRef.current?.contains(heading)) return;

    // Wait for the app's route scroll and the browser's history restoration before aligning the heading.
    const frame = window.requestAnimationFrame(() => heading.scrollIntoView());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div ref={referenceRef} className="yaku-reference">
      <section className="intro yaku-reference-intro">
        <h1>{t('Yaku')}</h1>
      </section>
      <nav ref={navigationRef} aria-label={t('Yaku by han')} className="yaku-section-links">
        {sections.map(({ id, label }) => (
          <a key={id} href={`#${id}`} aria-current={activeSection === id ? 'location' : undefined}>{label}</a>
        ))}
      </nav>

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
