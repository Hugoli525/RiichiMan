import { useId, useMemo, useReducer, useRef, useState, type Dispatch } from 'react';
import { ALL_TILES, getTile, hasAvailableTileCopy, TILE_GROUPS, type TileDefinition } from '../../mahjong/tiles';
import { createHandTile, newInstanceId } from '../../mahjong/hand';
import CrossIcon from '../../ui/CrossIcon';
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
import { editHand, emptyHandEditor, handTileIds, type HandEdit, type HandEditFeedback, type HandEditorState, type HandState } from '../../mahjong/state';
import { TileDragProvider, usePlacedTileDrag, useTileGroupDrop, useWallTileDrag } from './tileDrag';
import { MAX_INDICATORS_PER_ROW, validateAndScore, type ScoreContext, type ScoreResult, type Wind } from '../../mahjong/scoring';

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
  const { elementProps, isDragging } = useWallTileDrag(tile.id);
  const destination = t(activeMeld ? 'the selected meld' : 'the hand area');
  const tileName = t(tile.label);
  return (
    <button
      {...elementProps}
      type="button"
      className={`palette-tile${isDragging ? ' is-dragging' : ''}`}
      aria-label={t('Add {tile} to {destination}. Drag to place.', { tile: tileName, destination })}
      title={t('Tap to add {tile}; drag to {destination}', { tile: tileName, destination })}
      onClick={() => add(tile.id)}
    >
      <TileFace tile={tile} />
    </button>
  );
}

function TileWall({ add, activeMeld, rejection }: {
  add: (tileId: string) => void;
  activeMeld: boolean;
  rejection?: { tileId: string; message: string };
}) {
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
            {rejection && getTile(rejection.tileId)?.group === name && (
              <p className="copy-limit-message">{rejection.message}</p>
            )}
          </section>
        ))}
      </div>
    </section>
  );
}

function HandTile({
  item,
  index,
  autoOrder,
  remove,
}: {
  item: { instanceId: string; definition: TileDefinition };
  index: number;
  autoOrder: boolean;
  remove: () => void;
}) {
  const { t } = useLanguage();
  const tileName = t(item.definition.label);
  const { elementProps, isDragging } = usePlacedTileDrag(null, {
    instanceId: item.instanceId, tileId: item.definition.id,
  });
  return (
    <li
      {...elementProps}
      className={`hand-tile${isDragging ? ' is-dragging' : ''}`}
      title={t(autoOrder ? 'Drag to move this tile' : 'Drag to rearrange or move this tile')}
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
        <CrossIcon size={12} />
      </button>
    </li>
  );
}

function HandArea({
  state,
  dispatch,
  activeMeldId,
  autoOrder,
}: {
  state: HandState;
  dispatch: Dispatch<HandEdit>;
  activeMeldId: string | null;
  autoOrder: boolean;
}) {
  const { t } = useLanguage();
  const { elementProps, isDropTarget } = useTileGroupDrop(null);
  const active = activeMeldId !== null;
  return (
    <section
      {...elementProps}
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
                autoOrder={autoOrder}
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
  const { elementProps, isDragging } = usePlacedTileDrag(meld.id, item);
  return (
    <button
      {...elementProps}
      type="button"
      className={`meld-slot filled${isDragging ? ' is-dragging' : ''}`}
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
  rejection,
}: {
  meld: Meld;
  index: number;
  active: boolean;
  setActive: () => void;
  remove: () => void;
  removeTile: (instanceId: string) => void;
  changeType: (type: MeldType) => void;
  rejection?: string;
}) {
  const { t } = useLanguage();
  const { elementProps, isDropTarget } = useTileGroupDrop(meld.id);
  const errors = validateMeld(meld, t);
  const size = meldSize(meld.type);
  const title = t(meldLabel(meld.type));
  const showTileBacks = meld.type === 'ankan' && errors.length === 0;
  return (
    <article
      {...elementProps}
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
            <CrossIcon size={16} />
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
      {rejection && <p className="copy-limit-message">{rejection}</p>}
      {errors.length > 0 && (
        <p className={`meld-validation${meld.tiles.length < size ? ' is-incomplete' : ''}`} role="status">
          {errors[0]}
        </p>
      )}
      {active && (
        <p className="meld-hint">
          {t('Tap a tile in the Tile Wall to add it here. Drag a placed tile to move it, or tap it to remove it. Choose Select concealed hand to go back.')}
        </p>
      )}
    </article>
  );
}

function IndicatorPicker({
  label,
  values,
  error,
  onAdd,
  onRemove,
}: {
  label: string;
  values: string[];
  error?: string;
  onAdd: (value: string) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useLanguage();
  const labelId = useId();
  const keyboardHintId = useId();
  const errorId = useId();
  const select = useRef<HTMLSelectElement>(null);
  const full = values.length >= MAX_INDICATORS_PER_ROW;
  return (
    <fieldset className="indicator-picker">
      <legend id={labelId}>{t(label)}</legend>
      <ol className="indicator-tiles" role="list">
        {Array.from({ length: MAX_INDICATORS_PER_ROW }, (_, index) => {
          const tile = getTile(values[index] ?? '');
          return (
            <li key={index}>
              {tile ? (
                <button
                  className="indicator-tile"
                  type="button"
                  aria-label={t('Remove {tile} (indicator {index})', { tile: t(tile.label), index: index + 1 })}
                  onClick={() => {
                    onRemove(index);
                    // A full row re-enables the selector after the removal renders.
                    requestAnimationFrame(() => select.current?.focus());
                  }}
                >
                  <TileFace tile={tile} compact />
                  <span className="indicator-remove"><CrossIcon size={12} /></span>
                </button>
              ) : (
                <>
                  <span className="tile-face compact tile-back" aria-hidden="true" />
                  <span className="sr-only">{t('Empty tile slot {index}', { index: index + 1 })}</span>
                </>
              )}
            </li>
          );
        })}
      </ol>
      <select
        ref={select}
        aria-labelledby={labelId}
        aria-describedby={error ? `${keyboardHintId} ${errorId}` : keyboardHintId}
        value=""
        disabled={full}
        onKeyDown={(event) => {
          if (event.altKey || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
          if (CSS.supports('selector(:open)') && event.currentTarget.matches(':open')) return;
          // On a closed native select, arrow keys can commit a value instead of opening the list.
          event.preventDefault();
          try {
            event.currentTarget.showPicker?.();
          } catch {
            // Browsers that restrict showPicker still support opening the native list with Space.
          }
        }}
        onChange={(event) => {
          if (event.currentTarget.value) onAdd(event.currentTarget.value);
        }}
      >
        <option value="">{t(full ? 'All indicator slots filled' : 'Choose a tile')}</option>
        {ALL_TILES.map((tile) => <option value={tile.id} key={tile.id}>{t(tile.label)}</option>)}
      </select>
      <span id={keyboardHintId} hidden>{t('Press Space to open the tile list.')}</span>
      <p className="indicator-error" id={errorId} aria-live="polite" role={error ? 'status' : undefined}>{error}</p>
    </fieldset>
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
          {t(result.structurallyComplete ? 'Structure complete' : 'Incomplete')}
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
              <span>{t('Han')}</span>
              <strong>{result.han}</strong>
            </div>
            <div>
              <span>{t('Fu')}</span>
              <strong>{result.fu ?? '-'}</strong>
            </div>
            <div>
              <span>{t('Limit')}</span>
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
  scoreContext: ScoreContext;
  confirmation: { hand: HandState; context: ScoreContext } | null;
  feedback: (HandEditFeedback & { copyLimitLocation?: CopyLimitLocation }) | null;
  rejectedIndicator?: { row: IndicatorRow; tileIdentity: string };
}

type IndicatorRow = 'doraIndicators' | 'uraIndicators';
type ScoreSettings = Omit<ScoreContext, 'winningTileId' | IndicatorRow>;
type CopyLimitLocation = { wallTileId: string } | { meldId: string };

const autoOrderStorageKey = 'riichiman.auto-order';

function readAutoOrder(): boolean {
  try {
    return window.localStorage.getItem(autoOrderStorageKey) === 'true';
  } catch {
    return false;
  }
}

type CalculatorAction = HandEdit
  | { type: 'update-scoring-inputs'; changes: Partial<ScoreSettings> }
  | { type: 'add-indicator'; row: IndicatorRow; tileId: string }
  | { type: 'remove-indicator'; row: IndicatorRow; index: number }
  | { type: 'confirm-hand' };

function calculatorReducer(current: CalculatorState, action: CalculatorAction): CalculatorState {
  const { editor, scoreContext } = current;
  if (action.type === 'confirm-hand') {
    return {
      ...current,
      confirmation: {
        hand: editor.hand,
        context: {
          ...scoreContext,
          winningTileId: editor.winningTileId || (editor.hand.concealed.at(-1)?.tileId ?? ''),
        },
      },
      feedback: null,
      rejectedIndicator: undefined,
    };
  }
  if (action.type === 'update-scoring-inputs') {
    const uraIndicators = action.changes.riichi === 'none' ? [] : scoreContext.uraIndicators;
    return {
      ...current,
      scoreContext: { ...scoreContext, ...action.changes, uraIndicators },
      confirmation: null,
      rejectedIndicator: undefined,
    };
  }
  if (action.type === 'remove-indicator') {
    return {
      ...current,
      scoreContext: {
        ...scoreContext,
        [action.row]: scoreContext[action.row].filter((_, index) => index !== action.index),
      },
      confirmation: null,
      rejectedIndicator: undefined,
    };
  }
  const indicators = [...scoreContext.doraIndicators, ...scoreContext.uraIndicators];
  if (action.type === 'add-indicator') {
    const values = scoreContext[action.row];
    const tile = getTile(action.tileId);
    if (!tile || values.length >= MAX_INDICATORS_PER_ROW || (action.row === 'uraIndicators' && scoreContext.riichi === 'none')) return current;
    if (!hasAvailableTileCopy([...handTileIds(editor.hand), ...indicators], tile)) {
      return { ...current, rejectedIndicator: { row: action.row, tileIdentity: tile.copyType } };
    }
    return {
      ...current,
      scoreContext: { ...scoreContext, [action.row]: [...values, tile.id] },
      confirmation: null,
      rejectedIndicator: undefined,
    };
  }

  const { state, invalidateScore, feedback } = editHand(editor, action, indicators);
  if (state === editor && !feedback) return current;
  let copyLimitLocation: CopyLimitLocation | undefined;
  if (feedback?.type === 'rejected' && feedback.reason === 'copy-limit') {
    if (action.type === 'add-wall-tile') copyLimitLocation = { wallTileId: action.tile.tileId };
    if (action.type === 'place-tile' && action.group !== null) copyLimitLocation = { meldId: action.group };
  }
  return {
    ...current,
    editor: state,
    confirmation: invalidateScore ? null : current.confirmation,
    feedback: feedback ? { ...feedback, copyLimitLocation } : invalidateScore ? null : current.feedback,
    rejectedIndicator: invalidateScore ? undefined : current.rejectedIndicator,
  };
}

export default function ScoreCalculator() {
  const { t } = useLanguage();
  const [{ editor, scoreContext, confirmation, feedback, rejectedIndicator }, dispatch] = useReducer(
    calculatorReducer,
    undefined,
    () => ({ editor: emptyHandEditor(readAutoOrder()), scoreContext: emptyScoreContext, confirmation: null, feedback: null }),
  );
  // Score the submitted snapshot so a language change can regenerate diagnostics for the same winning tile.
  const scoreResult = useMemo(
    () => confirmation && validateAndScore(confirmation.hand, confirmation.context, t),
    [confirmation, t],
  );
  const { hand: state, activeMeldId, autoOrder, winningTileId } = editor;
  const setAutoOrder = (enabled: boolean) => {
    dispatch({ type: 'set-auto-order', enabled });
    try {
      window.localStorage.setItem(autoOrderStorageKey, String(enabled));
    } catch {
      // Keep the preference for the current visit if storage is unavailable.
    }
  };
  const scoreFeedback = scoreResult?.legalWin
    ? 'Hand confirmed: legal win.'
    : 'Hand checked. Review the validation details below.';
  const message = feedback ? editMessage(feedback, t) : scoreResult ? t(scoreFeedback) : '';
  const copyLimitLocation = feedback?.copyLimitLocation;
  const [newMeldType, setNewMeldType] = useState<MeldType>('chi');
  const expectedCount = expectedConcealedTileCount(state.melds.length);
  const concealedTileIds = new Set(state.concealed.map((tile) => tile.tileId));
  const winningTileOptions = Array.from(concealedTileIds).flatMap((tileId) => {
    const tile = getTile(tileId);
    return tile ? [{ value: tile.id, label: tile.label }] : [];
  });
  const setOption = <K extends keyof ScoreSettings>(key: K, value: ScoreSettings[K]) => {
    if (Object.is(scoreContext[key], value)) return;
    dispatch({ type: 'update-scoring-inputs', changes: { [key]: value } });
  };
  const indicatorError = rejectedIndicator && t(
    'All four copies of {tile} are already used in the hand, melds, or indicators.',
    { tile: t(getTile(rejectedIndicator.tileIdentity)?.label ?? 'Tile') },
  );

  return (
    <TileDragProvider t={t} onEdit={dispatch}>
      <>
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
                <button type="button" className="edit-meld" onClick={() => dispatch({ type: 'select-concealed' })}>
                  {t('Select concealed hand')}
                </button>
              )}
              <div className="hand-order-and-count">
                <label className="hand-auto-order">
                  <input
                    type="checkbox"
                    checked={autoOrder}
                    onChange={(event) => setAutoOrder(event.currentTarget.checked)}
                  />
                  {t('Auto order')}
                </label>
                <div className="hand-count" aria-live="polite">
                  <strong>{state.concealed.length} / {expectedCount}</strong> {t('Tiles')}
                </div>
              </div>
            </div>
          </div>
          <HandArea state={state} dispatch={dispatch} activeMeldId={activeMeldId} autoOrder={autoOrder} />
          <div className="hand-footer">
            <p>{(!copyLimitLocation && message) || t('The concealed section includes your winning tile.')}</p>
            <button
              className="clear-button"
              type="button"
              onClick={() => dispatch({ type: 'clear-concealed' })}
              disabled={!state.concealed.length}
            >
              {t('Clear hand')}
            </button>
          </div>
        </section>
        <TileWall
          add={(tileId) => dispatch({ type: 'add-wall-tile', tile: createHandTile(tileId) })}
          activeMeld={Boolean(activeMeldId)}
          rejection={copyLimitLocation && 'wallTileId' in copyLimitLocation ? { tileId: copyLimitLocation.wallTileId, message } : undefined}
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
                  rejection={copyLimitLocation && 'meldId' in copyLimitLocation && copyLimitLocation.meldId === meld.id ? message : undefined}
                  setActive={() => dispatch({ type: 'toggle-active-meld', meldId: meld.id })}
                  remove={() => dispatch({ type: 'remove-meld', meldId: meld.id })}
                  removeTile={(instanceId) =>
                    dispatch({ type: 'remove-tile', group: meld.id, instanceId })
                  }
                  changeType={(meldType) =>
                    dispatch({ type: 'change-meld-type', meldId: meld.id, meldType })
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
              onClick={() => dispatch({ type: 'create-meld', meldType: newMeldType, id: newInstanceId('meld') })}
              disabled={state.melds.length >= 4}
            >
              {t('Add meld')}
            </button>
          </div>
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
              onChange={(tileId) => dispatch({ type: 'select-winning-tile', tileId })}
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
                { value: 'riichi', label: 'Riichi' },
                { value: 'double-riichi', label: 'Double Riichi' },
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
                <YakuName name={label} />
              </label>
            ))}
          </div>
          <div className="indicator-grid">
            <IndicatorPicker
              label="Dora indicators"
              values={scoreContext.doraIndicators}
              error={rejectedIndicator?.row === 'doraIndicators' ? indicatorError : undefined}
              onAdd={(tileId) => dispatch({ type: 'add-indicator', row: 'doraIndicators', tileId })}
              onRemove={(index) => dispatch({ type: 'remove-indicator', row: 'doraIndicators', index })}
            />
            {scoreContext.riichi !== 'none' && (
              <IndicatorPicker
                label="Ura dora indicators"
                values={scoreContext.uraIndicators}
                error={rejectedIndicator?.row === 'uraIndicators' ? indicatorError : undefined}
                onAdd={(tileId) => dispatch({ type: 'add-indicator', row: 'uraIndicators', tileId })}
                onRemove={(index) => dispatch({ type: 'remove-indicator', row: 'uraIndicators', index })}
              />
            )}
          </div>
          <div className="confirm-row">
            <button type="button" className="confirm-button" onClick={() => dispatch({ type: 'confirm-hand' })}>
              {t('Confirm Hand')}
            </button>
          </div>
          {scoreResult && <ScorePanel result={scoreResult} />}
        </section>
        <p className="sr-only" role="status">
          {message}
        </p>
      </>
    </TileDragProvider>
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
        'copy-limit': 'You can use up to four copies of each tile across the hand, melds, and indicators.',
        'unknown-tile': 'That tile is unavailable.',
        'meld-full': 'That meld has no empty tile slots.',
        'meld-limit': 'A hand can contain at most four declared meld groups.',
      }[feedback.reason]);
  }
}
