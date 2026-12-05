import { useState } from 'react';
import { lookupTablePayments, type TablePayments } from './mahjong/scoring-table';
import './scoring-tables.css';

const fuValues = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
const hanColumns = [
  { han: 1, label: '1' },
  { han: 2, label: '2' },
  { han: 3, label: '3' },
  { han: 4, label: '4' },
  { han: 5, label: '5' },
  { han: 6, label: '6–7' },
  { han: 8, label: '8–10' },
  { han: 11, label: '11+' },
  { han: 13, label: 'Yakuman', yakumanCount: 1 },
];
const points = new Intl.NumberFormat('en-US');

function samePayments(cell: TablePayments, other: TablePayments) {
  return (
    cell.limit === other.limit &&
    cell.ron === other.ron &&
    cell.tsumoDealer === other.tsumoDealer &&
    cell.tsumoNonDealer === other.tsumoNonDealer
  );
}

function PaymentAmount({ amount }: { amount?: number }) {
  if (amount !== undefined) return points.format(amount);
  return (
    <>
      <span className="score-tables-dash" aria-hidden="true">—</span>
      <span className="sr-only">unavailable</span>
    </>
  );
}

function ScoreCellContents({ cell }: { cell: TablePayments }) {
  if (cell.ron === undefined && cell.tsumoDealer === undefined) return <PaymentAmount />;

  return (
    <>
      {cell.limit && <span className="score-tables-limit">{cell.limit}</span>}
      <span className="score-tables-ron">
        <span className="sr-only">Ron </span><PaymentAmount amount={cell.ron} />
      </span>
      <span className="score-tables-tsumo">
        <span className="sr-only">Tsumo </span>
        {cell.tsumoNonDealer !== undefined && (
          <>
            <span className="score-tables-non-dealer">
              <span className="sr-only">each non-dealer pays </span>{points.format(cell.tsumoNonDealer)}
            </span>
            {' / '}
          </>
        )}
        <span className="score-tables-dealer">
          {cell.tsumoDealer !== undefined && (
            <span className="sr-only">{cell.tsumoNonDealer === undefined ? 'each opponent pays ' : 'dealer pays '}</span>
          )}
          <PaymentAmount amount={cell.tsumoDealer} />
        </span>
      </span>
    </>
  );
}

function PaymentTable({ dealer, kiriageMangan }: { dealer: boolean; kiriageMangan: boolean }) {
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
      <h2 id={heading}>{title}</h2>
      <div className="score-tables-scroll" role="region" aria-label={`${title} scoring table`} tabIndex={0}>
        <table className="score-tables-grid" aria-labelledby={heading}>
          <thead>
            <tr>
              <th scope="col">Fu / Han</th>
              {hanColumns.map(({ han, label }) => (
                <th scope="col" key={han} id={columnId(han)}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scores.map((row, index) => (
              <tr key={fuValues[index]}>
                <th scope="row" id={rowId(fuValues[index])}>{fuValues[index]} fu</th>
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

const fuRules = [
  ['Base for a win', '20 fu'],
  ['Closed hand won by ron', '+10 fu'],
  ['Tsumo, except pinfu', '+2 fu'],
  ['Dragon, seat wind, or round wind pair', '+2 fu'],
  ['Double-wind pair', '+2 fu'],
  ['Edge, closed, or pair wait', '+2 fu'],
  ['Sequence, two-sided wait, or shanpon wait', '0 fu'],
  ['Triplet of simples', '+2 open / +4 concealed'],
  ['Triplet of terminals or honors', '+4 open / +8 concealed'],
  ['Kan of simples', '+8 open / +16 concealed'],
  ['Kan of terminals or honors', '+16 open / +32 concealed'],
  ['Triplet completed by ron on a shanpon wait', 'Use open triplet fu'],
  ['Pinfu tsumo', '20 fu total'],
  ['Open ron with no other fu', '+2 before rounding (30 fu total)'],
  ['Seven Pairs', '25 fu fixed'],
  ['Rounding', 'Round up to a multiple of 10, except for Seven Pairs'],
];

function FuTable() {
  return (
    <section className="score-tables-section">
      <h2 id="fu-calculation">Fu calculation</h2>
      <div className="score-tables-fu">
        <table className="score-tables-grid" aria-labelledby="fu-calculation">
          <thead><tr><th scope="col">Condition</th><th scope="col">Fu</th></tr></thead>
          <tbody>
            {fuRules.map(([condition, fu]) => (
              <tr key={condition}><th scope="row">{condition}</th><td>{fu}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function ScoringTables() {
  const [kiriageMangan, setKiriageMangan] = useState(true);

  return (
    <>
      <section className="intro score-tables-intro">
        <div>
          <h1>Scoring Tables</h1>
          <p className="intro-copy">
            Large numbers show ron. Smaller numbers show tsumo per opponent, in non-dealer / dealer order
            when payments differ. A dash marks an unavailable payment. Fu does not affect the 5 han and higher tiers.
          </p>
        </div>
        <div className="score-tables-options">
          <button
            className="score-tables-toggle"
            type="button"
            aria-pressed={kiriageMangan}
            aria-describedby="kiriage-explanation"
            onClick={() => setKiriageMangan((enabled) => !enabled)}
          >
            <span className="score-tables-switch" aria-hidden="true" />
            Kiriage Mangan
          </button>
          <p id="kiriage-explanation">Upgrades 4 han 30 fu and 3 han 60 fu to Mangan.</p>
        </div>
      </section>
      <PaymentTable dealer kiriageMangan={kiriageMangan} />
      <PaymentTable dealer={false} kiriageMangan={kiriageMangan} />
      <FuTable />
    </>
  );
}
