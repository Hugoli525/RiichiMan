import { useMemo, useReducer, useState, type Dispatch } from 'react';
import { DragDropProvider, useDraggable, type DragEndEvent } from '@dnd-kit/react';
import { PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom';
import { getTile, TILE_GROUPS, type TileDefinition } from '../../mahjong/tiles';
import { createHandTile, newInstanceId } from '../../mahjong/hand';
import TileFace from '../../ui/TileFace';
import YakuName from '../../ui/YakuName';
import { useLanguage } from '../../i18n/language';
import type { Translate } from '../../i18n/messages';
import {
  expectedConcealedTileCount,
  meldLabel,
  meldSize,
  validateMeld,
  type Meld,
  type MeldType,
} from '../../mahjong/melds';
import { editHand, emptyHandEditor, type HandEdit, type HandEditFeedback, type HandEditorState, type HandState } from '../../mahjong/state';
import { readTileDrop, useTileDragPlugins, useTileDropTarget } from './tileDrag';
import { validateAndScore, type ScoreContext, type ScoreResult, type Wind } from '../../mahjong/scoring';

const emptyScoreContext: ScoreContext = {
  winningTileId: '',
  method: 'ron',
  seatWind: 'south',
  roundWind: 'east',
  riichi: 'none',
  ippatsu: false,
  tenhou: false,
  chiihou: false,
  rinshan: false,
  chankan: false,
  haitei: false,
  houtei: false,
  doraIndicators: [],
  uraIndicators: [],
};
const meldTypeOptions = [
  { value: 'chi', label: 'Chi - sequence' },
  { value: 'pon', label: 'Pon - triplet' },
  { value: 'daiminkan', label: 'Daiminkan - open kan' },
  { value: 'ankan', label: 'Ankan - concealed kan' },
];

function PaletteTile({
  tile,
  add,
  activeMeld,
}: {
  tile: TileDefinition;
  add: (tileId: string) => void;
  activeMeld: boolean;
}) {
  const { t } = useLanguage();
  const { ref, isDragging } = useDraggable({
    id: `palette-${tile.id}`,
    type: 'palette-tile',
    data: { kind: 'palette-tile', tileId: tile.id },
  });
  const destination = t(activeMeld ? 'the selected meld' : 'the hand area');
  const tileName = t(tile.label);
  return (
    <button
      ref={ref}
      type="button"
      className={`palette-tile${isDragging ? ' is-dragging' : ''}`}
      aria-describedby="tile-drag-instructions"
      aria-roledescription={t('draggable')}
      aria-label={t('Add {tile} to {destination}. Drag to place.', { tile: tileName, destination })}
      title={t('Tap to add {tile}; drag to {destination}', { tile: tileName, destination })}
      onClick={() => add(tile.id)}
    >
      <TileFace tile={tile} />
    </button>
  );
}

function TileWall({ add, activeMeld }: { add: (tileId: string) => void; activeMeld: boolean }) {
  const { t } = useLanguage();
  return (
    <section className="palette" aria-labelledby="palette-heading">
      <div className="palette-heading">
        <div>
          <h2 id="palette-heading">{t('Choose your tiles')}</h2>
        </div>
        <span className="palette-tip">{t('Tap to add / Drag to place')}</span>
      </div>
      <div className="tile-groups">
        {TILE_GROUPS.map(({ name, tiles }, groupIndex) => (
          <section className="tile-group" key={name} aria-labelledby={`group-${groupIndex}`}>
            <h3 id={`group-${groupIndex}`}>
              <span className={`group-dot ${name.toLowerCase()}`} />
              {t(name)}
            </h3>
            <div className={name === 'Honors' ? 'tile-grid honor-grid' : 'tile-grid'}>
              {tiles.map((tile) => (
                <PaletteTile key={tile.id} tile={tile} add={add} activeMeld={activeMeld} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </section>
  );
}

function HandTile({
  item,
  index,
  remove,
}: {
  item: { instanceId: string; definition: TileDefinition };
  index: number;
  remove: () => void;
}) {
  const { t } = useLanguage();
  const tileName = t(item.definition.label);
  const drag = useDraggable({
    id: `hand-source-${item.instanceId}`,
    type: 'selected-tile',
    data: { kind: 'selected-tile', group: null, instanceId: item.instanceId, tileId: item.definition.id },
  });
  const drop = useTileDropTarget(null, item.instanceId);
  return (
    <li
      {...drop.attributes}
      ref={(element) => {
        drag.ref(element);
        drop.ref(element);
      }}
      className={`hand-tile${drag.isDragging ? ' is-dragging' : ''}`}
      aria-describedby="tile-drag-instructions"
      aria-roledescription={t('draggable')}
      title={t('Drag to rearrange or move this tile')}
    >
      <TileFace tile={item.definition} compact />
      <span className="sr-only">
        {t('{tile}, position {index}', { tile: tileName, index: index + 1 })}
      </span>
      <button
        type="button"
        className="remove-tile"
        aria-label={t('Remove {tile} from concealed hand', { tile: tileName })}
        onClick={remove}
      >
        x
      </button>
    </li>
  );
}

function HandArea({
  state,
  dispatch,
  activeMeldId,
}: {
  state: HandState;
  dispatch: Dispatch<HandEdit>;
  activeMeldId: string | null;
}) {
  const { t } = useLanguage();
  const { ref, isDropTarget, attributes } = useTileDropTarget(null);
  const active = activeMeldId !== null;
  return (
    <section
      {...attributes}
      ref={ref}
      className={`hand-area${isDropTarget ? ' is-drop-target' : ''}${state.concealed.length ? ' has-tiles' : ''}`}
      aria-label={t('Concealed hand area')}
      aria-describedby="hand-hint"
    >
      {state.concealed.length === 0 ? (
        <div className="empty-hand">
          <span>{t(active ? 'Select tiles to fill the selected meld' : 'Tap a tile or drag it here')}</span>
        </div>
      ) : (
        <ol className="hand-tiles" aria-label={t('Concealed tiles')}>
          {state.concealed.map((item, index) => {
            const definition = getTile(item.tileId);
            return definition ? (
              <HandTile
                key={item.instanceId}
                item={{ instanceId: item.instanceId, definition }}
                index={index}
                remove={() => dispatch({ type: 'remove-tile', group: null, instanceId: item.instanceId })}
              />
            ) : null;
          })}
        </ol>
      )}
      <span id="hand-hint" className="sr-only">
        {t('Drag tiles between the concealed hand and melds, or drop a placed tile outside all groups to remove it.')}
      </span>
    </section>
  );
}

function MeldTile({
  meld,
  item,
  hidden,
  remove,
}: {
  meld: Meld;
  item: Meld['tiles'][number];
  hidden: boolean;
  remove: () => void;
}) {
  const { t } = useLanguage();
  const tile = getTile(item.tileId)!;
  const drag = useDraggable({
    id: `meld-source-${meld.id}-${item.instanceId}`,
    type: 'selected-tile',
    data: { kind: 'selected-tile', group: meld.id, instanceId: item.instanceId, tileId: tile.id },
  });
  const drop = useTileDropTarget(meld.id, item.instanceId);
  return (
    <button
      {...drop.attributes}
      ref={(element) => {
        drag.ref(element);
        drop.ref(element);
      }}
      type="button"
      className={`meld-slot filled${drag.isDragging ? ' is-dragging' : ''}`}
      aria-describedby="tile-drag-instructions"
      aria-roledescription={t('draggable')}
      aria-label={t(hidden ? 'Remove concealed {tile} from meld' : 'Remove {tile} from meld', { tile: t(tile.label) })}
      title={t('Drag to rearrange or move; click to remove')}
      onClick={remove}
    >
      {hidden
        ? <span className="tile-face compact tile-back" aria-hidden="true" />
        : <TileFace tile={tile} compact />}
    </button>
  );
}

function MeldCard({
  meld,
  index,
  active,
  setActive,
  remove,
  removeTile,
  changeType,
}: {
  meld: Meld;
  index: number;
  active: boolean;
  setActive: () => void;
  remove: () => void;
  removeTile: (instanceId: string) => void;
  changeType: (type: MeldType) => void;
}) {
  const { t } = useLanguage();
  const { ref, isDropTarget, attributes } = useTileDropTarget(meld.id);
  const errors = validateMeld(meld, t);
  const size = meldSize(meld.type);
  const title = t(meldLabel(meld.type));
  const showTileBacks = meld.type === 'ankan' && errors.length === 0;
  return (
    <article
      {...attributes}
      ref={ref}
      className={`meld-card${active ? ' is-editing' : ''}${isDropTarget ? ' is-drop-target' : ''}${errors.length && meld.tiles.length >= size ? ' is-invalid' : ''}`}
    >
      <div className="meld-card-heading">
        <h3>{t('Meld {index}', { index: index + 1 })}</h3>
        <select
          className="meld-type-select"
          aria-label={t('Meld {index} type', { index: index + 1 })}
          value={meld.type}
          onChange={(event) => changeType(event.target.value as MeldType)}
        >
          {meldTypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <div className="meld-actions">
          <button type="button" className="edit-meld" aria-pressed={active} onClick={setActive}>
            {t(active ? 'Editing' : 'Edit tiles')}
          </button>
          <button
            type="button"
            className="remove-meld"
            aria-label={t('Remove {meld} meld {index}', { meld: title, index: index + 1 })}
            onClick={remove}
          >
            x
          </button>
        </div>
      </div>
      <div className="meld-slots" aria-label={t('{meld} tiles', { meld: title })}>
        {Array.from({ length: Math.max(size, meld.tiles.length) }, (_, slotIndex) => {
          const item = meld.tiles[slotIndex];
          return item ? (
            <MeldTile
              key={item.instanceId}
              meld={meld}
              item={item}
              hidden={showTileBacks && (slotIndex === 0 || slotIndex === size - 1)}
              remove={() => removeTile(item.instanceId)}
            />
          ) : (
            <span
              className="meld-slot empty"
              key={`empty-${slotIndex}`}
              aria-label={t('Empty tile slot {index}', { index: slotIndex + 1 })}
            />
          );
        })}
      </div>
      {errors.length > 0 && (
        <p className={`meld-validation${meld.tiles.length < size ? ' is-incomplete' : ''}`} role="status">
          {errors[0]}
        </p>
      )}
      {active && (
        <p className="meld-hint">
          {t('Tap a Tile Wall tile to add it here. Drag a placed tile to move it, or click it to remove it.')}
        </p>
      )}
    </article>
  );
}

function IndicatorPicker({
  label,
  values,
  options,
  onAdd,
  onRemove,
}: {
  label: string;
  values: string[];
  options: string[];
  onAdd: (value: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState('');
  return (
    <div className="indicator-picker">
      <label>
        {t(label)}
        <div className="indicator-control">
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">{t('Choose a tile')}</option>
            {options.map((id) => (
              <option value={id} key={id}>
                {t(getTile(id)?.label ?? 'Tile')}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              if (selected && values.length < 5) {
                onAdd(selected);
                setSelected('');
              }
            }}
            disabled={!selected || values.length >= 5}
          >
            {t('Add')}
          </button>
        </div>
      </label>
      {values.length > 0 && (
        <ul className="indicator-list">
          {values.map((id, index) => (
            <li key={`${id}-${index}`}>
              {t(getTile(id)?.label ?? 'Tile')}
              <button
                type="button"
                aria-label={t('Remove {label} {index}', { label: t(label), index: index + 1 })}
                onClick={() => onRemove(index)}
              >
                x
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ScorePanel({ result }: { result: ScoreResult }) {
  const { language, t } = useLanguage();
  return (
    <section
      className={`score-result${result.legalWin ? ' is-legal' : ' is-invalid'}`}
      aria-live="polite"
      aria-labelledby="result-title"
    >
      <div className="result-heading">
        <div>
          <h3 id="result-title">
            {t(result.legalWin
              ? 'Legal winning hand'
              : result.structurallyComplete
                ? 'Complete shape, no legal win'
                : 'Hand needs attention')}
          </h3>
        </div>
        <span className={`result-badge${result.legalWin ? ' success' : ''}`}>
          {t(result.structurallyComplete ? 'STRUCTURE COMPLETE' : 'INCOMPLETE')}
        </span>
      </div>
      {!result.legalWin ? (
        <ul className="validation-messages">
          {result.messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      ) : (
        <>
          <div className="score-summary">
            <div>
              <span>{t('HAN')}</span>
              <strong>{result.han}</strong>
            </div>
            <div>
              <span>{t('FU')}</span>
              <strong>{result.fu ?? '-'}</strong>
            </div>
            <div>
              <span>{t('LIMIT')}</span>
              <strong>{result.limit ? t(result.limit) : '-'}</strong>
              {result.cap && <span className="score-cap">{t('capped at {limit}', { limit: t(result.cap) })}</span>}
            </div>
          </div>
          <div className="score-details">
            <section>
              <h4>{t('Yaku')}</h4>
              <ul className="yaku-list">
                {result.yaku.map((yaku, index) => (
                  <li key={`${yaku.name}-${index}`}>
                    <YakuName name={yaku.name} />{' '}
                    <strong>{yaku.yakuman ? t('Yakuman') : t('{count} han', { count: yaku.han })}</strong>
                  </li>
                ))}
              </ul>
            </section>
            {result.fu !== null && (
              <section>
                <h4>{t('Fu breakdown')}</h4>
                <ul className="fu-list">
                  {result.fuBreakdown.map((item, index) => (
                    <li key={`${item.name}-${index}`}>
                      <span>{t(item.name)}</span>
                      <strong>{t('{count} fu', { count: item.fu })}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="payment-line">
            <strong>{t('{count} points', { count: result.payments?.total.toLocaleString(language) ?? '0' })}</strong>
            <span>
              {t(result.method)} / {t(result.dealer ? 'dealer' : 'non-dealer')}
            </span>
          </div>
        </>
      )}
    </section>
  );
}

function FieldSelect<T extends string>({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: T;
  values: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const { t } = useLanguage();
  return (
    <label className="field-select">
      {t(label)}
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {values.map((option) => (
          <option key={option.value} value={option.value}>
            {t(option.label)}
          </option>
        ))}
      </select>
    </label>
  );
}
const windOptions: { value: Wind; label: string }[] = [
  { value: 'east', label: 'East' },
  { value: 'south', label: 'South' },
  { value: 'west', label: 'West' },
  { value: 'north', label: 'North' },
];
interface CalculatorState {
  editor: HandEditorState;
  confirmation: { hand: HandState; context: ScoreContext } | null;
  feedback: HandEditFeedback | null;
}

type CalculatorAction = HandEdit
  | { type: 'scoring-input-changed' }
  | { type: 'confirm-hand'; confirmation: NonNullable<CalculatorState['confirmation']> };

function calculatorReducer(current: CalculatorState, action: CalculatorAction): CalculatorState {
  if (action.type === 'confirm-hand') {
    return { ...current, confirmation: action.confirmation, feedback: null };
  }
  if (action.type === 'scoring-input-changed') return { ...current, confirmation: null };

  const { state, invalidateScore, feedback } = editHand(current.editor, action);
  if (state === current.editor && !feedback) return current;
  return {
    editor: state,
    confirmation: invalidateScore ? null : current.confirmation,
    feedback: feedback ?? (invalidateScore ? null : current.feedback),
  };
}

export default function ScoreCalculator() {
  const { t } = useLanguage();
  const dragPlugins = useTileDragPlugins(t);
  const [{ editor, confirmation, feedback }, dispatchHand] = useReducer(
    calculatorReducer,
    undefined,
    () => ({ editor: emptyHandEditor(), confirmation: null, feedback: null }),
  );
  // Score the submitted snapshot so a language change can regenerate diagnostics for the same winning tile.
  const scoreResult = useMemo(
    () => confirmation && validateAndScore(confirmation.hand, confirmation.context, t),
    [confirmation, t],
  );
  const { hand: state, activeMeldId, winningTileId } = editor;
  const scoreFeedback = scoreResult?.legalWin
    ? 'Hand confirmed: legal win.'
    : 'Hand checked. Review the validation details below.';
  const message = feedback ? editMessage(feedback, t) : scoreResult ? t(scoreFeedback) : '';
  const [newMeldType, setNewMeldType] = useState<MeldType>('chi');
  const [scoreContext, setScoreContext] = useState<ScoreContext>(emptyScoreContext);
  const expectedCount = expectedConcealedTileCount(state.melds.length);
  const concealedTileIds = new Set(state.concealed.map((tile) => tile.tileId));
  const winningTileOptions = Array.from(concealedTileIds).flatMap((tileId) => {
    const tile = getTile(tileId);
    return tile ? [{ value: tile.id, label: tile.label }] : [];
  });
  const setOption = <K extends keyof ScoreContext>(key: K, value: ScoreContext[K]) => {
    if (Object.is(scoreContext[key], value)) return;
    setScoreContext((current) => ({ ...current, [key]: value }));
    dispatchHand({ type: 'scoring-input-changed' });
  };
  const confirmHand = () => {
    dispatchHand({
      type: 'confirm-hand',
      confirmation: {
        hand: state,
        context: {
          ...scoreContext,
          winningTileId: winningTileId || (state.concealed.at(-1)?.tileId ?? ''),
        },
      },
    });
  };

  const handleDragEnd: DragEndEvent = (event) => {
    const drop = readTileDrop(event);
    if (!drop) return;
    const { source, destination } = drop;

    if (source.kind === 'palette-tile') {
      if (destination) {
        dispatchHand({ type: 'place-tile', tile: createHandTile(source.tileId), group: destination.group });
      }
      return;
    }

    if (!destination) {
      dispatchHand({ type: 'remove-tile', group: source.group, instanceId: source.instanceId, dropped: true });
      return;
    }

    const { group, insertion } = destination;
    dispatchHand({ type: 'move-tile', instanceId: source.instanceId, from: source.group, to: group, insertion });
  };

  return (
    <DragDropProvider
      plugins={dragPlugins}
      sensors={(defaults) => [
        ...defaults.filter((sensor) => sensor !== PointerSensor),
        PointerSensor.configure({
          activationConstraints(event) {
            return event.pointerType === 'touch'
              ? [new PointerActivationConstraints.Delay({ value: 250, tolerance: 8 })]
              : [new PointerActivationConstraints.Distance({ value: 5 })];
          },
          preventActivation: () => false,
        }),
      ]}
      onDragEnd={handleDragEnd}
    >
      <>
        <span id="tile-drag-instructions" hidden>
          {t('Press Space to pick up a tile. Use the arrow keys to move it, Space to drop it, or Escape to cancel.')}
        </span>
        <section className="intro" id="top">
          <div>
            <h1>{t('Score calculator')}</h1>
            <p className="intro-copy">{t('Build your winning hand, then check its yaku, fu, and payments.')}</p>
          </div>
          <div className="intro-tiles" aria-hidden="true">
            {['Sou1', 'Pin5-Dora', 'Ton'].map(face => (
              <img key={face} src={`/tiles/${face}.svg`} alt="" />
            ))}
          </div>
        </section>
        <section className="workbench" aria-labelledby="hand-heading">
          <div className="section-heading">
            <div>
              <h2 id="hand-heading">{t('The hand')}</h2>
            </div>
            <div className="hand-heading-actions">
              {activeMeldId && (
                <button type="button" className="edit-meld" onClick={() => dispatchHand({ type: 'select-concealed' })}>
                  {t('Select concealed hand')}
                </button>
              )}
              <div className="hand-count" aria-live="polite">
                <strong>{state.concealed.length}</strong>
                <span>
                  / {expectedCount} <small>{t('TILES')}</small>
                </span>
              </div>
            </div>
          </div>
          <HandArea state={state} dispatch={dispatchHand} activeMeldId={activeMeldId} />
          <div className="hand-footer">
            <p>{message || t('The concealed section includes your winning tile.')}</p>
            <button
              className="clear-button"
              type="button"
              onClick={() => dispatchHand({ type: 'clear-concealed' })}
              disabled={!state.concealed.length}
            >
              {t('Clear hand')}
            </button>
          </div>
        </section>
        <TileWall
          add={(tileId) => dispatchHand({ type: 'add-wall-tile', tile: createHandTile(tileId) })}
          activeMeld={Boolean(activeMeldId)}
        />
        <section className="melds-section" aria-labelledby="melds-heading">
          <div className="melds-title-row">
            <div>
              <h2 id="melds-heading">{t('Melds')}</h2>
            </div>
            <span className="meld-count">
              <strong>{state.melds.length}</strong> {t(state.melds.length === 1 ? 'declared meld' : 'declared melds')}
            </span>
          </div>
          <p className="melds-description">
            {t('Chi, pon, daiminkan, and ankan groups stay separate from your concealed tiles.')}
          </p>
          {state.melds.length > 0 && (
            <div className="meld-list">
              {state.melds.map((meld, index) => (
                <MeldCard
                  key={meld.id}
                  meld={meld}
                  index={index}
                  active={activeMeldId === meld.id}
                  setActive={() => dispatchHand({ type: 'toggle-active-meld', meldId: meld.id })}
                  remove={() => dispatchHand({ type: 'remove-meld', meldId: meld.id })}
                  removeTile={(instanceId) =>
                    dispatchHand({ type: 'remove-tile', group: meld.id, instanceId })
                  }
                  changeType={(meldType) =>
                    dispatchHand({ type: 'change-meld-type', meldId: meld.id, meldType })
                  }
                />
              ))}
            </div>
          )}
          <div className="add-meld-row">
            <label htmlFor="new-meld-type">{t('New meld type')}</label>
            <select
              id="new-meld-type"
              value={newMeldType}
              onChange={(event) => setNewMeldType(event.target.value as MeldType)}
            >
              {meldTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => dispatchHand({ type: 'create-meld', meldType: newMeldType, id: newInstanceId('meld') })}
              disabled={state.melds.length >= 4}
            >
              {t('Add meld')}
            </button>
          </div>
          {activeMeldId && (
            <p className="active-meld-note">
              {t('A meld is selected. Tap a wall tile to place it there; select the concealed area to return to hand building.')}
            </p>
          )}
        </section>
        <section className="score-setup" aria-labelledby="score-setup-heading">
          <div className="score-setup-heading">
            <h2 id="score-setup-heading">{t('Scoring inputs')}</h2>
          </div>
          <div className="score-input-grid">
            <FieldSelect
              label="Winning tile"
              value={winningTileId}
              values={[{ value: '', label: 'Use last concealed tile' }, ...winningTileOptions]}
              onChange={(tileId) => dispatchHand({ type: 'select-winning-tile', tileId })}
            />
            <FieldSelect
              label="Winning method"
              value={scoreContext.method}
              values={[
                { value: 'ron', label: 'Ron - discard' },
                { value: 'tsumo', label: 'Tsumo - self-draw' },
              ]}
              onChange={(value) => setOption('method', value)}
            />
            <FieldSelect
              label="Your seat wind"
              value={scoreContext.seatWind}
              values={windOptions}
              onChange={(value) => setOption('seatWind', value)}
            />
            <FieldSelect
              label="Round wind"
              value={scoreContext.roundWind}
              values={windOptions.slice(0, 2)}
              onChange={(value) => setOption('roundWind', value)}
            />
            <FieldSelect
              label="Riichi"
              value={scoreContext.riichi}
              values={[
                { value: 'none', label: 'Not declared' },
                { value: 'riichi', label: 'Riichi - 1 han' },
                { value: 'double-riichi', label: 'Double riichi - 2 han' },
              ]}
              onChange={(value) => setOption('riichi', value)}
            />
          </div>
          <div className="situation-options" aria-label={t('Situational yaku')}>
            <span>{t('Situational yaku')}</span>
            {(
              [
                ['ippatsu', 'Ippatsu'],
                ['tenhou', 'Tenhou'],
                ['chiihou', 'Chiihou'],
                ['rinshan', 'Rinshan Kaihou'],
                ['chankan', 'Chankan'],
                ['haitei', 'Haitei'],
                ['houtei', 'Houtei'],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <input
                  type="checkbox"
                  checked={scoreContext[key]}
                  onChange={(event) => setOption(key, event.target.checked)}
                />
                {t(label)}
              </label>
            ))}
          </div>
          <div className="indicator-grid">
            <IndicatorPicker
              label="Dora indicators"
              values={scoreContext.doraIndicators}
              options={TILE_GROUPS.flatMap((group) => group.tiles.map((tile) => tile.id))}
              onAdd={(id) => setOption('doraIndicators', [...scoreContext.doraIndicators, id])}
              onRemove={(index) =>
                setOption(
                  'doraIndicators',
                  scoreContext.doraIndicators.filter((_, itemIndex) => itemIndex !== index),
                )
              }
            />
            {scoreContext.riichi !== 'none' && (
              <IndicatorPicker
                label="Ura dora indicators - riichi only"
                values={scoreContext.uraIndicators}
                options={TILE_GROUPS.flatMap((group) => group.tiles.map((tile) => tile.id))}
                onAdd={(id) => setOption('uraIndicators', [...scoreContext.uraIndicators, id])}
                onRemove={(index) =>
                  setOption(
                    'uraIndicators',
                    scoreContext.uraIndicators.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
              />
            )}
          </div>
          <div className="confirm-row">
            <button type="button" className="confirm-button" onClick={confirmHand}>
              {t('Confirm Hand')}
            </button>
          </div>
          {scoreResult && <ScorePanel result={scoreResult} />}
        </section>
        <p className="sr-only" role="status">
          {message}
        </p>
      </>
    </DragDropProvider>
  );
}

function editMessage(feedback: HandEditFeedback, t: Translate): string {
  switch (feedback.type) {
    case 'tile-added': {
      const tile = t(getTile(feedback.tileId)?.label ?? 'Tile');
      return t(feedback.destination === null ? '{tile} added to the concealed hand.' : '{tile} added to meld.', { tile });
    }
    case 'meld-created':
      return t('New {meld} group created. Choose its tiles from the wall.', { meld: t(meldLabel(feedback.meldType)) });
    case 'concealed-cleared':
      return t('Concealed hand cleared.');
    case 'tile-dropped-outside':
      return t('Tile removed after being dropped outside all tile groups.');
    case 'rejected':
      return t({
        'duplicate-red-five': 'A hand can contain only one red five of each suit.',
        'copy-limit': 'You can use up to four copies of each tile across the hand and melds.',
        'unknown-tile': 'That tile is unavailable.',
        'meld-full': 'That meld has no empty tile slots.',
        'meld-limit': 'A hand can contain at most four declared meld groups.',
      }[feedback.reason]);
  }
}
