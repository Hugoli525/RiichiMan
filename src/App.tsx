import { useReducer, useState, type Dispatch } from 'react';
import { DragDropProvider, useDraggable, useDroppable, type DragEndEvent } from '@dnd-kit/react';
import { PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom';
import { getTile, TILE_BACK_IMAGE_SRC, TILE_GROUPS, type TileDefinition } from './tiles';
import {
  expectedConcealedTileCount,
  meldLabel,
  meldSize,
  validateMeld,
  type Meld,
  type MeldType,
} from './mahjong/melds';
import { canAddTile, emptyHandState, handReducer, type HandAction, type HandState } from './mahjong/state';
import { validateAndScore, type ScoreContext, type ScoreResult, type Wind } from './mahjong/scoring';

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
type SelectedTileDrag = {
  kind: 'selected-tile';
  container: 'concealed' | 'meld';
  instanceId: string;
  meldId?: string;
};
type PaletteTileDrag = { kind: 'palette-tile'; tileId: string };

function isPaletteTileDrag(data: unknown): data is PaletteTileDrag {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { kind?: unknown }).kind === 'palette-tile' &&
    typeof (data as { tileId?: unknown }).tileId === 'string'
  );
}
function isSelectedTileDrag(data: unknown): data is SelectedTileDrag {
  const value = data as Partial<SelectedTileDrag> | null;
  return Boolean(
    value &&
      value.kind === 'selected-tile' &&
      typeof value.instanceId === 'string' &&
      (value.container === 'concealed' || value.container === 'meld'),
  );
}
function TileFace({ tile, compact = false }: { tile: TileDefinition; compact?: boolean }) {
  return (
    <span className={`tile-face${compact ? ' compact' : ''}`} aria-hidden="true">
      <img src={tile.imageSrc} alt="" />
    </span>
  );
}
function TileBack({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`tile-face${compact ? ' compact' : ''}`} aria-hidden="true">
      <img src={TILE_BACK_IMAGE_SRC} alt="" />
    </span>
  );
}

function PaletteTile({
  tile,
  add,
  activeMeld,
}: {
  tile: TileDefinition;
  add: (tileId: string) => void;
  activeMeld: boolean;
}) {
  const { ref, isDragging } = useDraggable({
    id: `palette-${tile.id}`,
    type: 'palette-tile',
    data: { kind: 'palette-tile', tileId: tile.id },
  });
  const destination = activeMeld ? 'the selected meld' : 'the hand area';
  return (
    <button
      ref={ref}
      type="button"
      className={`palette-tile${isDragging ? ' is-dragging' : ''}`}
      aria-label={`Add ${tile.label} to ${destination}. Drag to place.`}
      title={`Tap to add ${tile.label}; drag to ${destination}`}
      onClick={() => add(tile.id)}
    >
      <TileFace tile={tile} />
    </button>
  );
}

function TileWall({ add, activeMeld }: { add: (tileId: string) => void; activeMeld: boolean }) {
  return (
    <section className="palette" aria-labelledby="palette-heading">
      <div className="palette-heading">
        <div>
          <p className="eyebrow">THE TILE WALL</p>
          <h2 id="palette-heading">Choose your tiles</h2>
        </div>
        <span className="palette-tip">Tap to add / Drag to place</span>
      </div>
      <div className="tile-groups">
        {TILE_GROUPS.map(({ name, tiles }, groupIndex) => (
          <section className="tile-group" key={name} aria-labelledby={`group-${groupIndex}`}>
            <h3 id={`group-${groupIndex}`}>
              <span className={`group-dot ${name.toLowerCase()}`} />
              {name}
              <span className="group-count">{name === 'Honors' ? '07' : '09'}</span>
            </h3>
            <div className={`tile-grid ${name === 'Honors' ? 'honor-grid' : ''}`}>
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
  const drag = useDraggable({
    id: `hand-source-${item.instanceId}`,
    type: 'selected-tile',
    data: { kind: 'selected-tile', container: 'concealed', instanceId: item.instanceId },
  });
  const drop = useDroppable({
    id: `hand-target-${item.instanceId}`,
    accept: (source) => isSelectedTileDrag(source.data) && source.data.container === 'concealed',
  });
  return (
    <li
      id={`hand-target-${item.instanceId}`}
      ref={(element) => {
        drag.ref(element);
        drop.ref(element);
      }}
      className={`hand-tile${drag.isDragging ? ' is-dragging' : ''}`}
      title="Drag left or right to rearrange"
    >
      <TileFace tile={item.definition} compact />
      <span className="sr-only">
        {item.definition.label}, position {index + 1}
      </span>
      <button
        type="button"
        className="remove-tile"
        aria-label={`Remove ${item.definition.label} from concealed hand`}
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
  dispatch: Dispatch<HandAction>;
  activeMeldId: string | null;
}) {
  const { ref, isDropTarget } = useDroppable({
    id: 'hand-drop-area',
    accept: (source) =>
      isPaletteTileDrag(source.data) ||
      (isSelectedTileDrag(source.data) && source.data.container === 'concealed'),
  });
  const active = state.melds.some((meld) => meld.id === activeMeldId);
  return (
    <section
      ref={ref}
      className={`hand-area${isDropTarget ? ' is-drop-target' : ''}${state.concealed.length ? ' has-tiles' : ''}`}
      aria-label="Concealed hand area"
      aria-describedby="hand-hint"
    >
      {state.concealed.length === 0 ? (
        <div className="empty-hand">
          <span>{active ? 'Select tiles to fill the selected meld' : 'Tap a tile or drag it here'}</span>
        </div>
      ) : (
        <ol className="hand-tiles" aria-label="Concealed tiles">
          {state.concealed.map((item, index) => {
            const definition = getTile(item.tileId);
            return definition ? (
              <HandTile
                key={item.instanceId}
                item={{ instanceId: item.instanceId, definition }}
                index={index}
                remove={() => dispatch({ type: 'remove-concealed', instanceId: item.instanceId })}
              />
            ) : null;
          })}
        </ol>
      )}
      <span id="hand-hint" className="sr-only">
        Drop wall tiles here. Drag a selected tile onto another tile to rearrange it, or outside this area to
        remove it.
      </span>
    </section>
  );
}

function MeldTile({
  meld,
  item,
  index,
  remove,
}: {
  meld: Meld;
  item: Meld['tiles'][number];
  index: number;
  remove: () => void;
}) {
  const tile = getTile(item.tileId)!;
  const drag = useDraggable({
    id: `meld-source-${meld.id}-${item.instanceId}`,
    type: 'selected-tile',
    data: { kind: 'selected-tile', container: 'meld', meldId: meld.id, instanceId: item.instanceId },
  });
  const drop = useDroppable({
    id: `meld-target-${meld.id}-${item.instanceId}`,
    accept: (source) =>
      isSelectedTileDrag(source.data) && source.data.container === 'meld' && source.data.meldId === meld.id,
  });
  const hidden = meld.type === 'ankan' && (index === 0 || index === meldSize(meld.type) - 1);
  return (
    <button
      id={`meld-target-${meld.id}-${item.instanceId}`}
      ref={(element) => {
        drag.ref(element);
        drop.ref(element);
      }}
      type="button"
      className={`meld-slot filled${drag.isDragging ? ' is-dragging' : ''}`}
      aria-label={`Remove ${hidden ? 'concealed ' : ''}${tile.label} from meld`}
      title="Drag left or right to rearrange; click to remove"
      onClick={remove}
    >
      {hidden ? <TileBack compact /> : <TileFace tile={tile} compact />}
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
}: {
  meld: Meld;
  index: number;
  active: boolean;
  setActive: () => void;
  remove: () => void;
  removeTile: (instanceId: string) => void;
}) {
  const { ref, isDropTarget } = useDroppable({
    id: `meld-drop-${meld.id}`,
    accept: (source) =>
      isPaletteTileDrag(source.data) ||
      (isSelectedTileDrag(source.data) && source.data.container === 'meld' && source.data.meldId === meld.id),
  });
  const errors = validateMeld(meld);
  const size = meldSize(meld.type);
  const title = meldLabel(meld.type);
  return (
    <article
      ref={ref}
      className={`meld-card${active ? ' is-editing' : ''}${isDropTarget ? ' is-drop-target' : ''}${errors.length && meld.tiles.length === size ? ' is-invalid' : ''}`}
    >
      <div className="meld-card-heading">
        <div>
          <p className="eyebrow">MELD {String(index + 1).padStart(2, '0')}</p>
          <h3>{title}</h3>
        </div>
        <div className="meld-actions">
          <button type="button" className="edit-meld" aria-pressed={active} onClick={setActive}>
            {active ? 'Editing' : 'Edit tiles'}
          </button>
          <button
            type="button"
            className="remove-meld"
            aria-label={`Remove ${title} meld ${index + 1}`}
            onClick={remove}
          >
            x
          </button>
        </div>
      </div>
      <div className="meld-slots" aria-label={`${title} tiles`}>
        {Array.from({ length: size }, (_, slotIndex) => {
          const item = meld.tiles[slotIndex];
          return item ? (
            <MeldTile
              key={item.instanceId}
              meld={meld}
              item={item}
              index={slotIndex}
              remove={() => removeTile(item.instanceId)}
            />
          ) : (
            <span
              className="meld-slot empty"
              key={`empty-${slotIndex}`}
              aria-label={`Empty tile slot ${slotIndex + 1}`}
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
          Tap a tile in the wall or drag it into this group. Drag a placed tile to rearrange it, or click it
          to remove it.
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
  const [selected, setSelected] = useState('');
  return (
    <div className="indicator-picker">
      <label>
        {label}
        <div className="indicator-control">
          <select value={selected} onChange={(event) => setSelected(event.target.value)}>
            <option value="">Choose a tile</option>
            {options.map((id) => (
              <option value={id} key={id}>
                {getTile(id)?.label}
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
            Add
          </button>
        </div>
      </label>
      {values.length > 0 && (
        <ul className="indicator-list">
          {values.map((id, index) => (
            <li key={`${id}-${index}`}>
              {getTile(id)?.label}
              <button
                type="button"
                aria-label={`Remove ${label} ${index + 1}`}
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
  return (
    <section
      className={`score-result${result.legalWin ? ' is-legal' : ' is-invalid'}`}
      aria-live="polite"
      aria-labelledby="result-title"
    >
      <div className="result-heading">
        <div>
          <p className="eyebrow">HAND CHECK</p>
          <h3 id="result-title">
            {result.legalWin
              ? 'Legal winning hand'
              : result.structurallyComplete
                ? 'Complete shape, no legal win'
                : 'Hand needs attention'}
          </h3>
        </div>
        <span className={`result-badge${result.legalWin ? ' success' : ''}`}>
          {result.structurallyComplete ? 'STRUCTURE COMPLETE' : 'INCOMPLETE'}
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
              <span>HAN</span>
              <strong>{result.han}</strong>
            </div>
            <div>
              <span>FU</span>
              <strong>{result.fu ?? '-'}</strong>
            </div>
            <div>
              <span>LIMIT</span>
              <strong>{result.limit ?? '-'}</strong>
            </div>
          </div>
          <div className="score-details">
            <section>
              <h4>Yaku</h4>
              <ul className="yaku-list">
                {result.yaku.map((yaku, index) => (
                  <li key={`${yaku.name}-${index}`}>
                    <span>{yaku.name}</span>
                    <strong>{yaku.yakuman ? 'Yakuman' : `${yaku.han} han`}</strong>
                  </li>
                ))}
              </ul>
            </section>
            {result.fu !== null && (
              <section>
                <h4>Fu breakdown</h4>
                <ul className="fu-list">
                  {result.fuBreakdown.map((item, index) => (
                    <li key={`${item.name}-${index}`}>
                      <span>{item.name}</span>
                      <strong>{item.fu} fu</strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <div className="payment-line">
            <strong>{result.payments?.total.toLocaleString()} points</strong>
            <span>
              {result.method === 'ron'
                ? `ron / ${result.dealer ? 'dealer' : 'non-dealer'}`
                : `tsumo / ${result.dealer ? 'dealer' : 'non-dealer'}`}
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
  return (
    <label className="field-select">
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {values.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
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
function dropPlacement(targetId: string, nativeEvent?: Event) {
  const clientX =
    nativeEvent && 'clientX' in nativeEvent && typeof nativeEvent.clientX === 'number'
      ? nativeEvent.clientX
      : undefined;
  const target = document.getElementById(targetId);
  if (clientX === undefined || !target) return 'before' as const;
  const bounds = target.getBoundingClientRect();
  return clientX >= bounds.left + bounds.width / 2 ? ('after' as const) : ('before' as const);
}

export default function App() {
  const [state, dispatch] = useReducer(handReducer, undefined, emptyHandState);
  const [message, setMessage] = useState('');
  const [activeMeldId, setActiveMeldId] = useState<string | null>(null);
  const [newMeldType, setNewMeldType] = useState<MeldType>('chi');
  const [winningInstanceId, setWinningInstanceId] = useState('');
  const [scoreContext, setScoreContext] = useState<ScoreContext>(emptyScoreContext);
  const [scoreResult, setScoreResult] = useState<ScoreResult | null>(null);
  const expectedCount = expectedConcealedTileCount(state.melds.length);
  const dispatchHand = (action: HandAction) => {
    dispatch(action);
    setScoreResult(null);
  };
  const addTileToMeld = (meldId: string, tileId: string) => {
    const admission = canAddTile(state, tileId);
    if (admission !== 'ok') {
      setMessage(admissionMessage(admission));
      return;
    }
    const meld = state.melds.find((item) => item.id === meldId);
    if (!meld || meld.tiles.length >= meldSize(meld.type)) {
      setMessage('That meld has no empty tile slots.');
      return;
    }
    dispatchHand({ type: 'add-meld-tile', meldId, tileId });
    if (activeMeldId === meldId && meld.tiles.length + 1 >= meldSize(meld.type)) setActiveMeldId(null);
    setMessage(`${getTile(tileId)?.label ?? 'Tile'} added to meld.`);
  };
  const addTile = (tileId: string) => {
    setScoreResult(null);
    const admission = canAddTile(state, tileId);
    if (admission !== 'ok') {
      setMessage(admissionMessage(admission));
      return;
    }
    const activeMeld = state.melds.find((meld) => meld.id === activeMeldId);
    if (activeMeld) {
      addTileToMeld(activeMeld.id, tileId);
      return;
    }
    dispatch({ type: 'add-concealed', tileId });
    setWinningInstanceId('');
    setMessage(`${getTile(tileId)?.label ?? 'Tile'} added to the concealed hand.`);
  };
  const addMeld = () => {
    if (state.melds.length >= 4) return;
    const id = `meld-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
    dispatchHand({ type: 'create-meld', meldType: newMeldType, id });
    setActiveMeldId(id);
    setMessage(`New ${meldLabel(newMeldType)} group created. Choose its tiles from the wall.`);
  };
  const setOption = <K extends keyof ScoreContext>(key: K, value: ScoreContext[K]) => {
    setScoreContext((current) => ({ ...current, [key]: value }));
    setScoreResult(null);
  };
  const confirmHand = () => {
    const winning =
      state.concealed.find((tile) => tile.instanceId === winningInstanceId) ?? state.concealed.at(-1);
    const result = validateAndScore(state, { ...scoreContext, winningTileId: winning?.tileId ?? '' });
    setScoreResult(result);
    setMessage(
      result.legalWin ? 'Hand confirmed: legal win.' : 'Hand checked. Review the validation details below.',
    );
  };

  const handleDragEnd: DragEndEvent = (event) => {
    if (event.canceled) return;
    const data = event.operation.source?.data;
    const targetId = event.operation.target?.id;
    if (isPaletteTileDrag(data)) {
      if (targetId === 'hand-drop-area') addTile(data.tileId);
      else if (typeof targetId === 'string' && targetId.startsWith('meld-drop-'))
        addTileToMeld(targetId.slice('meld-drop-'.length), data.tileId);
      return;
    }
    if (!isSelectedTileDrag(data)) return;
    if (
      typeof targetId === 'string' &&
      data.container === 'concealed' &&
      targetId.startsWith('hand-target-')
    )
      dispatchHand({
        type: 'reorder-concealed',
        instanceId: data.instanceId,
        targetInstanceId: targetId.slice('hand-target-'.length),
        placement: dropPlacement(targetId, event.nativeEvent),
      });
    else if (
      typeof targetId === 'string' &&
      data.container === 'meld' &&
      targetId.startsWith(`meld-target-${data.meldId}-`)
    )
      dispatchHand({
        type: 'reorder-meld-tile',
        meldId: data.meldId!,
        instanceId: data.instanceId,
        targetInstanceId: targetId.slice(`meld-target-${data.meldId}-`.length),
        placement: dropPlacement(targetId, event.nativeEvent),
      });
    else if (
      targetId !== (data.container === 'concealed' ? 'hand-drop-area' : `meld-drop-${data.meldId}`)
    ) {
      if (data.container === 'concealed')
        dispatchHand({ type: 'remove-concealed', instanceId: data.instanceId });
      else dispatchHand({ type: 'remove-meld-tile', meldId: data.meldId!, instanceId: data.instanceId });
      setMessage('Tile removed after being dropped outside its group.');
    }
  };

  return (
    <DragDropProvider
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
      <main className="page-shell">
        <header className="topbar">
          <a className="brand" href="#top" aria-label="Riichi school home">
            <span className="brand-mark">R</span>
            <span>
              RIICHI<span className="brand-light"> SCHOOL</span>
            </span>
          </a>
          <div className="top-note">
            <span className="status-dot" /> HAND BUILDER <span className="top-divider">/</span> STEP 01
          </div>
        </header>
        <section className="intro" id="top">
          <p className="eyebrow">YOUR TABLE IS READY</p>
          <h1>
            Build your <em>winning</em> hand.
          </h1>
          <p className="intro-copy">
            Choose tiles from the wall below. We will help you read your hand, one tile at a time.
          </p>
        </section>
        <section className="workbench" aria-labelledby="hand-heading">
          <div className="section-heading">
            <div>
              <p className="eyebrow">CONCEALED TILES</p>
              <h2 id="hand-heading">The hand</h2>
            </div>
            <div className="hand-heading-actions">
              {activeMeldId && (
                <button type="button" className="edit-meld" onClick={() => setActiveMeldId(null)}>
                  Select concealed hand
                </button>
              )}
              <div className="hand-count" aria-live="polite">
                <strong>{state.concealed.length}</strong>
                <span>
                  / {expectedCount} <small>TILES</small>
                </span>
              </div>
            </div>
          </div>
          <HandArea state={state} dispatch={dispatchHand} activeMeldId={activeMeldId} />
          <div className="hand-footer">
            <p>{message || 'The concealed section includes your winning tile.'}</p>
            <button
              className="clear-button"
              type="button"
              onClick={() => {
                dispatchHand({ type: 'clear-concealed' });
                setWinningInstanceId('');
                setMessage('Concealed hand cleared.');
              }}
              disabled={!state.concealed.length}
            >
              Clear hand
            </button>
          </div>
        </section>
        <TileWall add={addTile} activeMeld={Boolean(activeMeldId)} />
        <section className="melds-section" aria-labelledby="melds-heading">
          <div className="melds-title-row">
            <div>
              <p className="eyebrow">DECLARED GROUPS</p>
              <h2 id="melds-heading">Melds</h2>
            </div>
            <span className="meld-count">
              <strong>{state.melds.length}</strong> declared {state.melds.length === 1 ? 'meld' : 'melds'}
            </span>
          </div>
          <p className="melds-description">
            Chi, pon, daiminkan, and ankan groups stay separate from your concealed tiles.
          </p>
          {state.melds.length > 0 && (
            <div className="meld-list">
              {state.melds.map((meld, index) => (
                <MeldCard
                  key={meld.id}
                  meld={meld}
                  index={index}
                  active={activeMeldId === meld.id}
                  setActive={() => setActiveMeldId(activeMeldId === meld.id ? null : meld.id)}
                  remove={() => {
                    dispatchHand({ type: 'remove-meld', meldId: meld.id });
                    if (activeMeldId === meld.id) setActiveMeldId(null);
                  }}
                  removeTile={(instanceId) =>
                    dispatchHand({ type: 'remove-meld-tile', meldId: meld.id, instanceId })
                  }
                />
              ))}
            </div>
          )}
          <div className="add-meld-row">
            <label htmlFor="new-meld-type">New meld type</label>
            <select
              id="new-meld-type"
              value={newMeldType}
              onChange={(event) => setNewMeldType(event.target.value as MeldType)}
            >
              <option value="chi">Chi - sequence</option>
              <option value="pon">Pon - triplet</option>
              <option value="daiminkan">Daiminkan - open kan</option>
              <option value="ankan">Ankan - concealed kan</option>
            </select>
            <button type="button" onClick={addMeld} disabled={state.melds.length >= 4}>
              Add meld
            </button>
          </div>
          {activeMeldId && (
            <p className="active-meld-note">
              A meld is selected. Tap a wall tile to place it there; select the concealed area to return to
              hand building.
            </p>
          )}
        </section>
        <section className="score-setup" aria-labelledby="score-setup-heading">
          <div className="score-setup-heading">
            <div>
              <p className="eyebrow">WIN DETAILS</p>
              <h2 id="score-setup-heading">Scoring inputs</h2>
            </div>
            <p>Results appear after you confirm.</p>
          </div>
          <div className="score-input-grid">
            <label className="field-select">
              Winning tile
              <select
                value={winningInstanceId}
                onChange={(event) => {
                  setWinningInstanceId(event.target.value);
                  setScoreResult(null);
                }}
              >
                <option value="">Use last concealed tile</option>
                {state.concealed.map((tile) => (
                  <option key={tile.instanceId} value={tile.instanceId}>
                    {getTile(tile.tileId)?.label} / {tile.instanceId.slice(-5)}
                  </option>
                ))}
              </select>
            </label>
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
          <div className="situation-options" aria-label="Situational yaku">
            <span>Situational yaku</span>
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
                {label}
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
              Confirm Hand
            </button>
            <p>Validation uses the concealed count shown above and treats each kan as one meld group.</p>
          </div>
          {scoreResult && <ScorePanel result={scoreResult} />}
        </section>
        <footer className="page-footer">
          <span>RIICHI SCHOOL / LEARN AT YOUR OWN PACE</span>
          <span>JAPANESE MAHJONG, MADE CLEAR.</span>
        </footer>
      </main>
      <p className="sr-only" role="status">
        {message}
      </p>
    </DragDropProvider>
  );
}

function admissionMessage(admission: ReturnType<typeof canAddTile>) {
  if (admission === 'duplicate-red-five') return 'A hand can contain only one red five of each suit.';
  if (admission === 'copy-limit')
    return 'You can use up to four copies of each tile across the hand and melds.';
  return 'That tile is unavailable.';
}
