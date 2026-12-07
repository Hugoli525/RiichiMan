import { getTile } from '../tiles';
import { checkTileAdmission, newInstanceId, type HandTile, removeTile } from '../hand';
import { meldSize, type Meld, type MeldType } from './melds';

export interface HandState {
  concealed: HandTile[];
  melds: Meld[];
}

// A null group ID identifies the Concealed hand. Other IDs identify Melds.
export type TileGroupId = string | null;
export type TileInsertion = { targetInstanceId: string; placement: 'before' | 'after' };

type EditRejection = Exclude<ReturnType<typeof checkTileAdmission>, 'ok'> | 'meld-full' | 'meld-limit';

type HandChange =
  | { type: 'place-tile'; group: TileGroupId; tileId: string }
  | { type: 'remove-tile'; group: TileGroupId; instanceId: string; dropped?: boolean }
  | { type: 'clear-concealed' }
  | { type: 'create-meld'; meldType: MeldType; id?: string }
  | { type: 'remove-meld'; meldId: string }
  | { type: 'change-meld-type'; meldId: string; meldType: MeldType }
  | {
      type: 'move-tile';
      instanceId: string;
      from: TileGroupId;
      to: TileGroupId;
      insertion?: TileInsertion;
    };

function reorderTiles(
  tiles: HandTile[],
  instanceId: string,
  targetInstanceId: string,
  placement: 'before' | 'after',
) {
  if (instanceId === targetInstanceId) return tiles;
  const sourceIndex = tiles.findIndex((tile) => tile.instanceId === instanceId);
  const targetIndex = tiles.findIndex((tile) => tile.instanceId === targetInstanceId);
  if (sourceIndex < 0 || targetIndex < 0) return tiles;
  const insertionIndex = targetIndex + (placement === 'after' ? 1 : 0) - (sourceIndex < targetIndex ? 1 : 0);
  if (insertionIndex === sourceIndex) return tiles;
  const withoutMoving = tiles.filter((tile) => tile.instanceId !== instanceId);
  return [...withoutMoving.slice(0, insertionIndex), tiles[sourceIndex]!, ...withoutMoving.slice(insertionIndex)];
}

function placeRedFiveFaceUp(type: MeldType, tiles: HandTile[]) {
  if (type !== 'ankan') return tiles;
  const redFiveIndex = tiles.findIndex((tile) => getTile(tile.tileId)?.red);
  if (redFiveIndex < 0 || tiles.length < 2) return tiles;
  const [redFive] = tiles.splice(redFiveIndex, 1);
  tiles.splice(1, 0, redFive!);
  return tiles;
}

function tileGroupIsFull(state: HandState, group: TileGroupId) {
  if (group === null) return false;
  const meld = state.melds.find(({ id }) => id === group);
  return !meld || meld.tiles.length >= meldSize(meld.type);
}

function moveTile(state: HandState, action: Extract<HandChange, { type: 'move-tile' }>): HandState | EditRejection {
  const { instanceId, from, to, insertion } = action;
  if (from !== to && tileGroupIsFull(state, to)) return 'meld-full';
  const tilesIn = (group: TileGroupId) =>
    group === null ? state.concealed : state.melds.find(({ id }) => id === group)?.tiles;
  const source = tilesIn(from);
  const destination = tilesIn(to);
  const tile = source?.find((item) => item.instanceId === instanceId);
  if (!source || !destination || !tile) return state;

  let updatedDestination: HandTile[];
  if (from === to) {
    if (!insertion) return state;
    updatedDestination = reorderTiles(source, instanceId, insertion.targetInstanceId, insertion.placement);
    if (updatedDestination === source) return state;
  } else {
    updatedDestination = [...destination];
    let index = destination.length;
    if (insertion) {
      const targetIndex = destination.findIndex((item) => item.instanceId === insertion.targetInstanceId);
      if (targetIndex < 0) return state;
      index = targetIndex + (insertion.placement === 'after' ? 1 : 0);
    }
    updatedDestination.splice(index, 0, tile);
  }

  const updatedSource = from === to ? updatedDestination : removeTile(source, instanceId);
  return {
    concealed: to === null ? updatedDestination : from === null ? updatedSource : state.concealed,
    melds: state.melds.map((meld) => {
      if (meld.id === to) return { ...meld, tiles: updatedDestination };
      if (meld.id === from) return { ...meld, tiles: updatedSource };
      return meld;
    }),
  };
}

function addTileToGroup(state: HandState, tileId: string, group: TileGroupId): HandState | EditRejection {
  const allTiles = [...state.concealed, ...state.melds.flatMap((meld) => meld.tiles)];
  const admission = checkTileAdmission(allTiles, tileId);
  if (admission !== 'ok') return admission;
  if (tileGroupIsFull(state, group)) return 'meld-full';

  const tile = { tileId, instanceId: newInstanceId(tileId) };
  if (group === null) return { ...state, concealed: [...state.concealed, tile] };
  return {
    ...state,
    melds: state.melds.map((meld) => meld.id === group
      ? { ...meld, tiles: placeRedFiveFaceUp(meld.type, [...meld.tiles, tile]) }
      : meld),
  };
}

function applyHandChange(state: HandState, action: HandChange): HandState | EditRejection {
  switch (action.type) {
    case 'place-tile':
      return addTileToGroup(state, action.tileId, action.group);
    case 'clear-concealed':
      return state.concealed.length ? { ...state, concealed: [] } : state;
    case 'create-meld':
      if (state.melds.length >= 4) return 'meld-limit';
      return {
        ...state,
        melds: [
          ...state.melds,
          { id: action.id ?? `meld-${newInstanceId(action.meldType)}`, type: action.meldType, tiles: [] },
        ],
      };
    case 'remove-meld': {
      const melds = state.melds.filter((meld) => meld.id !== action.meldId);
      return melds.length === state.melds.length ? state : { ...state, melds };
    }
    case 'change-meld-type': {
      const target = state.melds.find((meld) => meld.id === action.meldId);
      if (!target || target.type === action.meldType) return state;
      return {
        ...state,
        melds: state.melds.map((meld) =>
          meld.id === action.meldId ? { ...meld, type: action.meldType } : meld,
        ),
      };
    }
    case 'move-tile':
      return moveTile(state, action);
    case 'remove-tile': {
      if (action.group === null) {
        const concealed = removeTile(state.concealed, action.instanceId);
        return concealed === state.concealed ? state : { ...state, concealed };
      }
      const meld = state.melds.find((item) => item.id === action.group);
      if (!meld) return state;
      const tiles = removeTile(meld.tiles, action.instanceId);
      if (tiles === meld.tiles) return state;
      return {
        ...state,
        melds: state.melds.map((item) => item.id === meld.id ? { ...item, tiles } : item),
      };
    }
  }
}

export interface HandEditorState {
  hand: HandState;
  winningTileId: string;
  activeMeldId: TileGroupId;
}

export type HandEdit = HandChange
  | { type: 'add-wall-tile'; tileId: string }
  | { type: 'select-concealed' }
  | { type: 'toggle-active-meld'; meldId: string }
  | { type: 'select-winning-tile'; tileId: string };

export type HandEditFeedback =
  | { type: 'rejected'; reason: EditRejection }
  | { type: 'tile-added'; tileId: string; destination: TileGroupId }
  | { type: 'meld-created'; meldType: MeldType }
  | { type: 'concealed-cleared' }
  | { type: 'tile-dropped-outside' };

export function emptyHandEditor(): HandEditorState {
  return { hand: { concealed: [], melds: [] }, winningTileId: '', activeMeldId: null };
}

export function editHand(state: HandEditorState, edit: HandEdit): {
  state: HandEditorState;
  invalidateScore: boolean;
  feedback?: HandEditFeedback;
} {
  const unchanged = { state, invalidateScore: false };
  if (edit.type === 'select-winning-tile') {
    if (edit.tileId === state.winningTileId) return unchanged;
    if (edit.tileId && !state.hand.concealed.some((tile) => tile.tileId === edit.tileId)) return unchanged;
    return { state: { ...state, winningTileId: edit.tileId }, invalidateScore: true };
  }
  if (edit.type === 'select-concealed') {
    if (state.activeMeldId === null) return unchanged;
    return { state: { ...state, activeMeldId: null }, invalidateScore: false };
  }
  if (edit.type === 'toggle-active-meld') {
    if (!state.hand.melds.some((meld) => meld.id === edit.meldId)) return unchanged;
    const activeMeldId = state.activeMeldId === edit.meldId ? null : edit.meldId;
    return { state: { ...state, activeMeldId }, invalidateScore: false };
  }

  const action: HandChange = edit.type === 'add-wall-tile'
    ? { type: 'place-tile', tileId: edit.tileId, group: state.activeMeldId }
    : edit;

  const hand = applyHandChange(state.hand, action);
  if (typeof hand === 'string') return { ...unchanged, feedback: { type: 'rejected', reason: hand } };
  if (hand === state.hand) return unchanged;

  let activeMeldId = state.activeMeldId;
  let feedback: HandEditFeedback | undefined;
  const placement = action.type === 'place-tile' ? action.group
    : action.type === 'move-tile' && action.from !== action.to ? action.to : null;
  if (placement !== null && placement === activeMeldId && tileGroupIsFull(hand, placement)) activeMeldId = null;

  switch (action.type) {
    case 'create-meld':
      activeMeldId = hand.melds.at(-1)!.id;
      feedback = { type: 'meld-created', meldType: action.meldType };
      break;
    case 'remove-meld':
      if (activeMeldId === action.meldId) activeMeldId = null;
      break;
    case 'place-tile':
      feedback = { type: 'tile-added', tileId: action.tileId, destination: action.group };
      break;
    case 'clear-concealed':
      feedback = { type: 'concealed-cleared' };
      break;
    case 'remove-tile':
      if (action.dropped) feedback = { type: 'tile-dropped-outside' };
      break;
  }

  const winningTileId = hand.concealed.some((tile) => tile.tileId === state.winningTileId) ? state.winningTileId : '';
  return { state: { hand, winningTileId, activeMeldId }, invalidateScore: true, feedback };
}
