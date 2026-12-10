import { useState } from 'react';
import { generateChinitsuPuzzle, TILE_RANKS, type ChinitsuPuzzle } from './chinitsuPuzzle';
import { getTile, type TileDefinition } from '../../mahjong/tiles';
import TileFace from '../../ui/TileFace';
import { useLanguage } from '../../i18n/language';
import './chinitsuPractice.css';

const suits = [
  { name: 'Manzu', prefix: 'm' },
  { name: 'Souzu', prefix: 's' },
  { name: 'Pinzu', prefix: 'p' },
] as const;

function DiscardResults({
  puzzle,
  selectedRank,
  tiles,
}: {
  puzzle: ChinitsuPuzzle;
  selectedRank: number;
  tiles: TileDefinition[];
}) {
  const { t } = useLanguage();
  return (
    <table className="practice-results" aria-labelledby="practice-results-heading">
      <thead>
        <tr>
          <th scope="col">{t('Discard')}</th>
          <th scope="col">{t('Winning tiles')}</th>
          <th scope="col">{t('Total')}</th>
        </tr>
      </thead>
      <tbody>
        {TILE_RANKS.map((rank) => {
          const answer = puzzle.discards.find((discard) => discard.rank === rank);
          const isBest = answer?.total === puzzle.bestTotal;
          const selected = selectedRank === rank;

          return (
            <tr key={rank} data-result={isBest ? 'best' : selected ? 'incorrect' : undefined}>
              <th scope="row">
                <div className="practice-discard-label">
                  <TileFace tile={tiles[rank - 1]!} decorative={false} />
                  {(isBest || selected) && (
                    <span>
                      {isBest && <strong>{t('Best')}</strong>}
                      {selected && <span>{t('Your discard')}</span>}
                    </span>
                  )}
                </div>
              </th>
              <td>
                {answer?.waits.length ? (
                  <ul className="practice-waits" role="list" aria-label={t('Winning tiles and remaining copies')}>
                    {answer.waits.map((wait) => (
                      <li key={wait.rank}>
                        <TileFace tile={tiles[wait.rank - 1]!} decorative={false} />
                        <span className="practice-copy-count">
                          <span aria-hidden="true">×</span>
                          <span aria-hidden="true">{wait.copies}</span>
                          <span className="sr-only">{t('{count} remaining', { count: wait.copies })}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="practice-empty-result">{t(answer ? 'No waits' : 'Unavailable')}</span>
                )}
              </td>
              <td className="practice-total">{answer?.total ?? '—'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function ChinitsuPractice() {
  const { t } = useLanguage();
  const [suit, setSuit] = useState<(typeof suits)[number]>(suits[0]);
  const [puzzle, setPuzzle] = useState(() => generateChinitsuPuzzle());
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const tiles = TILE_RANKS.map((rank) => getTile(`${suit.prefix}${rank}`)!);
  const selectedRank = selectedIndex === null ? undefined : puzzle.hand[selectedIndex];
  const correct = puzzle.discards.some((discard) => discard.rank === selectedRank && discard.total === puzzle.bestTotal);

  function nextHand() {
    setPuzzle(generateChinitsuPuzzle(puzzle.hand));
    setSelectedIndex(null);
  }

  return (
    <div className="chinitsu-practice">
      <div className="intro">
        <div>
          <h1>{t('Chinitsu Practice')}</h1>
          <p className="intro-copy">{t('Discard one tile to leave yourself the most copies of tiles that complete your hand.')}</p>
        </div>
      </div>

      <section className="workbench" aria-labelledby="practice-hand-heading">
        <div className="section-heading practice-hand-heading">
          <h2 id="practice-hand-heading">{t('Your hand')}</h2>
          <fieldset className="practice-suits">
            <legend className="sr-only">{t('Tile suit')}</legend>
            {suits.map((option) => (
              <label key={option.name}>
                <input
                  className="sr-only"
                  type="radio"
                  name="practice-suit"
                  checked={suit === option}
                  onChange={() => setSuit(option)}
                />
                <span>{t(option.name)}</span>
              </label>
            ))}
          </fieldset>
        </div>

        <div className="hand-area practice-rack">
          {puzzle.hand.map((rank, index) => (
            <button
              key={index}
              type="button"
              className="practice-tile"
              aria-label={t('Discard {tile}', { tile: t(tiles[rank - 1]!.label) })}
              aria-disabled={selectedIndex !== null}
              tabIndex={selectedIndex !== null ? -1 : undefined}
              data-selected={selectedIndex === index}
              onClick={() => {
                if (selectedIndex === null) setSelectedIndex(index);
              }}
            >
              <TileFace tile={tiles[rank - 1]!} />
            </button>
          ))}
        </div>

        <div className="practice-actions">
          <button type="button" className="practice-next" onClick={nextHand}>{t('Next Hand')}</button>
        </div>
      </section>

      <div className="practice-feedback" role="status">
        {selectedRank !== undefined && (
          <>
            <h2 id="practice-results-heading">{t('Discard results')}</h2>
            <p>{t(correct ? 'Correct. Your discard leaves the most winning copies.' : 'Another discard leaves more winning copies.')}</p>
          </>
        )}
      </div>
      {selectedRank !== undefined && <DiscardResults puzzle={puzzle} selectedRank={selectedRank} tiles={tiles} />}
    </div>
  );
}
