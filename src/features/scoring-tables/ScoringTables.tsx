import { useEffect, useId, useState } from 'react';
import { useLanguage } from '../../i18n/language';
import { lookupTablePayments, type TablePayments } from './scoring-table';
import './scoring-tables.css';

const fuValues = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const hanColumns = [
  { han: 1, label: '1' },
  { han: 2, label: '2' },
  { han: 3, label: '3' },
  { han: 4, label: '4' },
  { han: 5, label: '5' },
  { han: 6, label: '6-7' },
  { han: 8, label: '8-10' },
  { han: 11, label: '11+' },
  { han: 13, label: 'Yakuman', yakumanCount: 1 },
];
const points = { en: new Intl.NumberFormat('en'), 'zh-Hant': new Intl.NumberFormat('zh-Hant') };

function samePayments(cell: TablePayments, other: TablePayments) {
  return (
    cell.limit === other.limit &&
    cell.ron === other.ron &&
    cell.tsumoDealer === other.tsumoDealer &&
    cell.tsumoNonDealer === other.tsumoNonDealer
  );
}

function PaymentAmount({ amount }: { amount?: number }) {
  const { language, t } = useLanguage();
  if (amount !== undefined) return points[language].format(amount);
  return (
    <>
      <span className="score-tables-dash" aria-hidden="true">—</span>
      <span className="sr-only">{t('unavailable')}</span>
    </>
  );
}

function ScoreCellContents({ cell }: { cell: TablePayments }) {
  const { t } = useLanguage();
  if (cell.ron === undefined && cell.tsumoDealer === undefined) return <PaymentAmount />;

  return (
    <>
      {cell.limit && <span className="score-tables-limit">{t(cell.limit)}</span>}
      <span className="score-tables-ron">
        <span className="sr-only">{t('Ron')} </span><PaymentAmount amount={cell.ron} />
      </span>
      <span className="score-tables-tsumo">
        <span className="sr-only">{t('Tsumo')} </span>
        {cell.tsumoNonDealer !== undefined && (
          <>
            <span className="score-tables-non-dealer">
              <span className="sr-only">{t('each non-dealer pays')} </span><PaymentAmount amount={cell.tsumoNonDealer} />
            </span>
            {' / '}
          </>
        )}
        <span className="score-tables-dealer">
          {cell.tsumoDealer !== undefined && (
            <span className="sr-only">{t(cell.tsumoNonDealer === undefined ? 'each opponent pays' : 'dealer pays')} </span>
          )}
          <PaymentAmount amount={cell.tsumoDealer} />
        </span>
      </span>
    </>
  );
}

function PaymentExample({ dealer, kiriageMangan }: { dealer: boolean; kiriageMangan: boolean }) {
  const { language, t } = useLanguage();
  const cell = lookupTablePayments({ dealer, han: 2, fu: 30, kiriageMangan });
  const format = points[language].format;
  const heading = t(dealer ? 'Dealer wins' : 'Non-dealer wins');
  const ron = t('The discarder pays {ron} points.', { ron: format(cell.ron!) });
  const tsumo = dealer
    ? t('Each opponent pays {each} points.', { each: format(cell.tsumoDealer!) })
    : t('The other two non-dealers pay {each} each. The dealer pays {dealer}.', {
        each: format(cell.tsumoNonDealer!),
        dealer: format(cell.tsumoDealer!),
      });

  return (
    <article>
      <h3>{heading}</h3>
      <div className="score-tables-excerpt">
        <div className="score-tables-scroll">
          <table className="score-tables-grid" aria-label={heading}>
            <thead>
              <tr><th scope="col">{t('Fu / Han')}</th><th scope="col">2</th></tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{t('{count} fu', { count: 30 })}</th>
                <td><ScoreCellContents cell={cell} /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <p><strong>{t('Ron')}</strong> {ron}</p>
          <p><strong>{t('Tsumo')}</strong> {tsumo}</p>
        </div>
      </div>
    </article>
  );
}

function PaymentTable({ dealer, kiriageMangan }: { dealer: boolean; kiriageMangan: boolean }) {
  const { t } = useLanguage();
  const seat = dealer ? 'dealer' : 'non-dealer';
  const title = dealer ? 'Dealer' : 'Non-dealer';
  const heading = `${seat}-payments`;
  const rowId = (fu: number) => `${seat}-fu-${fu}`;
  const columnId = (han: number) => `${seat}-han-${han}`;
  const scores = fuValues.map((fu) =>
    hanColumns.map(({ han, yakumanCount }) => lookupTablePayments({ han, yakumanCount, fu, dealer, kiriageMangan })),
  );

  return (
    <section className="score-tables-section">
      <h2 id={heading}>{t(title)}</h2>
      <div className="score-tables-scroll" role="region" aria-label={t('{player} scoring table', { player: t(title) })} tabIndex={0}>
        <table className="score-tables-grid" aria-labelledby={heading}>
          <thead>
            <tr>
              <th scope="col">{t('Fu / Han')}</th>
              {hanColumns.map(({ han, label }) => (
                <th scope="col" key={han} id={columnId(han)}>{t(label)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scores.map((row, index) => (
              <tr key={fuValues[index]}>
                <th scope="row" id={rowId(fuValues[index])}>{t('{count} fu', { count: fuValues[index] })}</th>
                {row.map((cell, column) => {
                  const hasPayment = cell.ron !== undefined || cell.tsumoDealer !== undefined;
                  let end = index + 1;
                  if (hasPayment) {
                    if (index > 0 && samePayments(cell, scores[index - 1][column])) return null;
                    while (end < scores.length && samePayments(cell, scores[end][column])) end++;
                  }
                  const han = hanColumns[column].han;
                  const headers = [columnId(han), ...fuValues.slice(index, end).map(rowId)];
                  return (
                    <td
                      key={han}
                      headers={headers.join(' ')}
                      rowSpan={end - index}
                      className={cell.limit ? 'score-tables-limit-cell' : undefined}
                    >
                      <ScoreCellContents cell={cell} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const fuGroups = [
  {
    heading: 'Winning method',
    rules: [
      ['Closed hand won by ron', '+10 fu'],
      ['Tsumo, except pinfu', '+2 fu'],
    ],
  },
  {
    heading: 'Pair type',
    rules: [
      ['Dragon, seat wind, or round wind pair', '+2 fu'],
      ['Double-wind pair', '+2 fu'],
    ],
  },
  {
    heading: 'Wait type',
    rules: [
      ['Edge, closed, or pair wait', '+2 fu'],
      ['Two-sided or shanpon wait', '0 fu'],
    ],
  },
  {
    heading: 'Triplet / quad type',
    rules: [
      ['Triplet of simples', '+2 open / +4 concealed'],
      ['Triplet of terminals or honors', '+4 open / +8 concealed'],
      ['Kan of simples', '+8 open / +16 concealed'],
      ['Kan of terminals or honors', '+16 open / +32 concealed'],
      ['Triplet completed by ron on a shanpon wait', 'Use open triplet fu'],
    ],
  },
  {
    heading: 'Special cases',
    rules: [
      ['Pinfu tsumo', '20 fu total'],
      ['Open ron with no other fu', '+2 before rounding (30 fu total)'],
      ['Seven Pairs', '25 fu fixed'],
    ],
  },
];

function FuTable() {
  const { t } = useLanguage();
  return (
    <section className="score-tables-section">
      <h2 id="fu-calculation">{t('Fu calculation')}</h2>
      <p id="fu-calculation-notes" className="score-tables-fu-note">
        {t('Start with 20 fu. Sequences add 0 fu. Round up to a multiple of 10 unless the hand has a fixed fu total.')}
      </p>
      <div className="score-tables-fu">
        <table className="score-tables-grid" aria-labelledby="fu-calculation" aria-describedby="fu-calculation-notes">
          <thead><tr><th scope="col">{t('Condition')}</th><th scope="col">{t('Fu')}</th></tr></thead>
          {fuGroups.map(({ heading, rules }) => (
            <tbody key={heading}>
              <tr><th className="score-tables-fu-category" scope="rowgroup" colSpan={2}>{t(heading)}</th></tr>
              {rules.map(([condition, fu]) => (
                <tr key={condition}><th scope="row">{t(condition)}</th><td>{t(fu)}</td></tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}

function KiriageToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  const { t } = useLanguage();
  const tooltipId = useId();
  const [hovered, setHovered] = useState(false);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const showTooltip = (hovered || keyboardFocused) && !dismissed;

  useEffect(() => {
    if (!showTooltip) return;

    function dismissTooltip(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true);
    }

    document.addEventListener('keydown', dismissTooltip);
    return () => document.removeEventListener('keydown', dismissTooltip);
  }, [showTooltip]);

  return (
    <div
      className="score-tables-options"
      onMouseEnter={() => {
        setHovered(true);
        setDismissed(false);
      }}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        className="score-tables-toggle"
        type="button"
        aria-pressed={enabled}
        aria-describedby={tooltipId}
        onClick={onToggle}
        onFocus={(event) => {
          if (!event.currentTarget.matches(':focus-visible')) return;
          setKeyboardFocused(true);
          setDismissed(false);
        }}
        onBlur={() => setKeyboardFocused(false)}
      >
        <span className="score-tables-switch" aria-hidden="true" />
        {t('Kiriage Mangan')}
      </button>
      <span id={tooltipId} className="score-tables-tooltip" role="tooltip" hidden={!showTooltip}>
        {t('Upgrades 4 han 30 fu and 3 han 60 fu to Mangan.')}
      </span>
    </div>
  );
}

export default function ScoringTables() {
  const { t } = useLanguage();
  const [kiriageMangan, setKiriageMangan] = useState(true);

  return (
    <>
      <section className="intro score-tables-intro">
        <div>
          <h1>{t('Scoring Tables')}</h1>
          <p className="intro-copy">
            {t('The top number shows how many points the player who discarded the winning tile pays for ron. ' +
              'The bottom number shows how much each of the other three players pays for tsumo. ' +
              'If the dealer wins by tsumo, all three pay the same amount. ' +
              'If a non-dealer wins by tsumo, the amounts are shown in “non-dealer / dealer” order. ' +
              'A dash means the payment does not apply. At 5 han or more, fu has no effect on the points.')}
          </p>
        </div>
        <div className="score-tables-examples">
          <h2>{t('example: 2 han, 30 fu')}</h2>
          <PaymentExample dealer kiriageMangan={kiriageMangan} />
          <PaymentExample dealer={false} kiriageMangan={kiriageMangan} />
        </div>
      </section>
      <KiriageToggle enabled={kiriageMangan} onToggle={() => setKiriageMangan((enabled) => !enabled)} />
      <PaymentTable dealer kiriageMangan={kiriageMangan} />
      <PaymentTable dealer={false} kiriageMangan={kiriageMangan} />
      <FuTable />
    </>
  );
}
