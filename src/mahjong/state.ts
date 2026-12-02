import { getTile } from '../tiles';
import { addTile, type HandTile, removeTile } from '../hand';
import { meldSize, type Meld, type MeldType } from './melds';

export interface HandState {
  concealed: HandTile[];
  melds: Meld[];
}

export const emptyHandState = (): HandState => ({ concealed: [], melds: [] });

// A null group ID identifies the Concealed hand. Other IDs identify Melds.
export type TileGroupId = string | null;
export type TileInsertion = { targetInstanceId: string; placement: 'before' | 'after' };

export function countAllCopies(state: HandState, tileId: string): number {
  const tile = getTile(tileId);
  if (!tile) return 0;
  return [...state.concealed, ...state.melds.flatMap((meld) => meld.tiles)].filter(
    (item) => getTile(item.tileId)?.copyType === tile.copyType,
  ).length;
}

export function canAddTile(
  state: HandState,
  tileId: string,
): 'ok' | 'unknown-tile' | 'copy-limit' | 'duplicate-red-five' {
  const tile = getTile(tileId);
  if (!tile) return 'unknown-tile';
  if (
    tile.red &&
    [...state.concealed, ...state.melds.flatMap((meld) => meld.tiles)].some((item) => item.tileId === tile.id)
  )
    return 'duplicate-red-five';
  if (countAllCopies(state, tileId) >= 4) return 'copy-limit';
  return 'ok';
}

function newInstanceId(tileId: string) {
  return `${tileId}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
}

export type HandAction =
  | { type: 'add-concealed'; tileId: string }
  | { type: 'remove-concealed'; instanceId: string }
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
    }
  | { type: 'add-meld-tile'; meldId: string; tileId: string }
  | { type: 'remove-meld-tile'; meldId: string; instanceId: string }
  | { type: 'clear-melds' };

function reorderTiles(
  tiles: HandTile[],
  instanceId: string,
  targetInstanceId: string,
  placement: 'before' | 'after',
) {
  if (instanceId === targetInstanceId) return tiles;
  const moving = tiles.find((tile) => tile.instanceId === instanceId);
  const target = tiles.find((tile) => tile.instanceId === targetInstanceId);
  if (!moving || !target) return tiles;
  const withoutMoving = tiles.filter((tile) => tile.instanceId !== instanceId);
  const targetIndex = withoutMoving.findIndex((tile) => tile.instanceId === targetInstanceId);
  const insertionIndex = targetIndex + (placement === 'after' ? 1 : 0);
  return [...withoutMoving.slice(0, insertionIndex), moving, ...withoutMoving.slice(insertionIndex)];
}

function placeRedFiveFaceUp(type: MeldType, tiles: HandTile[]) {
  if (type !== 'ankan') return tiles;
  const redFiveIndex = tiles.findIndex((tile) => getTile(tile.tileId)?.red);
  if (redFiveIndex < 0 || tiles.length < 2) return tiles;
  const [redFive] = tiles.splice(redFiveIndex, 1);
  tiles.splice(1, 0, redFive!);
  return tiles;
}

export function tileGroupIsFull(state: HandState, group: TileGroupId) {
  if (group === null) return false;
  const meld = state.melds.find(({ id }) => id === group);
  return !meld || meld.tiles.length >= meldSize(meld.type);
}

function moveTile(state: HandState, action: Extract<HandAction, { type: 'move-tile' }>): HandState {
  const { instanceId, from, to, insertion } = action;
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
    if (tileGroupIsFull(state, to)) return state;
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

export function handReducer(state: HandState, action: HandAction): HandState {
  switch (action.type) {
    case 'add-concealed': {
      if (canAddTile(state, action.tileId) !== 'ok') return state;
      const result = addTile(state.concealed, action.tileId);
      return result.added ? { ...state, concealed: result.hand } : state;
    }
    case 'remove-concealed':
      return { ...state, concealed: removeTile(state.concealed, action.instanceId) };
    case 'clear-concealed':
      return { ...state, concealed: [] };
    case 'create-meld':
      return {
        ...state,
        melds: [
          ...state.melds,
          { id: action.id ?? `meld-${newInstanceId(action.meldType)}`, type: action.meldType, tiles: [] },
        ],
      };
    case 'remove-meld':
      return { ...state, melds: state.melds.filter((meld) => meld.id !== action.meldId) };
    case 'change-meld-type':
      return {
        ...state,
        melds: state.melds.map((meld) =>
          meld.id === action.meldId ? { ...meld, type: action.meldType } : meld,
        ),
      };
    case 'move-tile':
      return moveTile(state, action);
    case 'add-meld-tile': {
      const meld = state.melds.find((item) => item.id === action.meldId);
      if (!meld || meld.tiles.length >= meldSize(meld.type) || canAddTile(state, action.tileId) !== 'ok')
        return state;
      return {
        ...state,
        melds: state.melds.map((item) =>
          item.id === meld.id
            ? {
                ...item,
                tiles: placeRedFiveFaceUp(item.type, [
                  ...item.tiles,
                  { instanceId: newInstanceId(action.tileId), tileId: action.tileId },
                ]),
              }
            : item,
        ),
      };
    }
    case 'remove-meld-tile':
      return {
        ...state,
        melds: state.melds.map((item) =>
          item.id === action.meldId ? { ...item, tiles: removeTile(item.tiles, action.instanceId) } : item,
        ),
      };
    case 'clear-melds':
      return { ...state, melds: [] };
  }
}
