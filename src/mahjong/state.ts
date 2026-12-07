import { getTile } from '../tiles';
import { checkTileAdmission, type HandTile, removeTile } from '../hand';
import { meldSize, type Meld, type MeldType } from './melds';

export interface HandState {
  concealed: HandTile[];
  melds: Meld[];
}

// A null group ID identifies the Concealed hand. Other IDs identify Melds.
export type TileGroupId = string | null;
export type TileInsertion = { targetInstanceId: string; placement: 'before' | 'after' };

type EditRejection = Exclude<ReturnType<typeof checkTileAdmission>, 'ok'> | 'meld-full' | 'meld-limit';

export type HandEdit =
  | { type: 'place-tile'; group: TileGroupId; tile: HandTile }
  | { type: 'remove-tile'; group: TileGroupId; instanceId: string; dropped?: boolean }
  | { type: 'clear-concealed' }
  | { type: 'create-meld'; meldType: MeldType; id: string }
  | { type: 'remove-meld'; meldId: string }
  | { type: 'change-meld-type'; meldId: string; meldType: MeldType }
  | {
      type: 'move-tile';
      instanceId: string;
      from: TileGroupId;
      to: TileGroupId;
      insertion?: TileInsertion;
    }
  | { type: 'add-wall-tile'; tile: HandTile }
  | { type: 'select-concealed' }
  | { type: 'toggle-active-meld'; meldId: string }
  | { type: 'select-winning-tile'; tileId: string };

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

function moveTile(state: HandState, action: Extract<HandEdit, { type: 'move-tile' }>): HandState | EditRejection {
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

function addTileToGroup(state: HandState, tile: HandTile, group: TileGroupId): HandState | EditRejection {
  const allTiles = [...state.concealed, ...state.melds.flatMap((meld) => meld.tiles)];
  const admission = checkTileAdmission(allTiles, tile.tileId);
  if (admission !== 'ok') return admission;
  if (tileGroupIsFull(state, group)) return 'meld-full';

  if (group === null) return { ...state, concealed: [...state.concealed, tile] };
  return {
    ...state,
    melds: state.melds.map((meld) => meld.id === group
      ? { ...meld, tiles: placeRedFiveFaceUp(meld.type, [...meld.tiles, tile]) }
      : meld),
  };
}

function removeTileFromGroup(state: HandState, group: TileGroupId, instanceId: string): HandState {
  if (group === null) {
    const concealed = removeTile(state.concealed, instanceId);
    return concealed === state.concealed ? state : { ...state, concealed };
  }
  const meld = state.melds.find((item) => item.id === group);
  if (!meld) return state;
  const tiles = removeTile(meld.tiles, instanceId);
  if (tiles === meld.tiles) return state;
  return { ...state, melds: state.melds.map((item) => item.id === group ? { ...item, tiles } : item) };
}

export interface HandEditorState {
  hand: HandState;
  winningTileId: string;
  activeMeldId: TileGroupId;
}

export type HandEditFeedback =
  | { type: 'rejected'; reason: EditRejection }
  | { type: 'tile-added'; tileId: string; destination: TileGroupId }
  | { type: 'meld-created'; meldType: MeldType }
  | { type: 'concealed-cleared' }
  | { type: 'tile-dropped-outside' };

export function emptyHandEditor(): HandEditorState {
  return { hand: { concealed: [], melds: [] }, winningTileId: '', activeMeldId: null };
}

interface HandEditResult {
  state: HandEditorState;
  invalidateScore: boolean;
  feedback?: HandEditFeedback;
}

function finishHandChange(
  state: HandEditorState,
  hand: HandState | EditRejection,
  { activeMeldId = state.activeMeldId, placedIn = null, feedback }: {
    activeMeldId?: TileGroupId;
    placedIn?: TileGroupId;
    feedback?: HandEditFeedback;
  } = {},
): HandEditResult {
  const unchanged = { state, invalidateScore: false };
  if (typeof hand === 'string') return { ...unchanged, feedback: { type: 'rejected', reason: hand } };
  if (hand === state.hand) return unchanged;

  const filledActiveMeld = placedIn !== null && placedIn === activeMeldId && tileGroupIsFull(hand, placedIn);
  const winningTileId = hand.concealed.some((tile) => tile.tileId === state.winningTileId) ? state.winningTileId : '';
  return {
    state: { hand, winningTileId, activeMeldId: filledActiveMeld ? null : activeMeldId },
    invalidateScore: true,
    feedback,
  };
}

export function editHand(state: HandEditorState, edit: HandEdit): HandEditResult {
  const { hand, activeMeldId, winningTileId } = state;
  const unchanged = { state, invalidateScore: false };

  switch (edit.type) {
    case 'select-winning-tile':
      if (edit.tileId === winningTileId) return unchanged;
      if (edit.tileId && !hand.concealed.some((tile) => tile.tileId === edit.tileId)) return unchanged;
      return { state: { ...state, winningTileId: edit.tileId }, invalidateScore: true };
    case 'select-concealed':
      if (activeMeldId === null) return unchanged;
      return { state: { ...state, activeMeldId: null }, invalidateScore: false };
    case 'toggle-active-meld':
      if (!hand.melds.some((meld) => meld.id === edit.meldId)) return unchanged;
      return { state: { ...state, activeMeldId: activeMeldId === edit.meldId ? null : edit.meldId }, invalidateScore: false };
    case 'add-wall-tile':
    case 'place-tile': {
      const group = edit.type === 'place-tile' ? edit.group : activeMeldId;
      return finishHandChange(state, addTileToGroup(hand, edit.tile, group), {
        placedIn: group,
        feedback: { type: 'tile-added', tileId: edit.tile.tileId, destination: group },
      });
    }
    case 'move-tile':
      return finishHandChange(state, moveTile(hand, edit), { placedIn: edit.from === edit.to ? null : edit.to });
    case 'remove-tile':
      return finishHandChange(state, removeTileFromGroup(hand, edit.group, edit.instanceId), {
        feedback: edit.dropped ? { type: 'tile-dropped-outside' } : undefined,
      });
    case 'clear-concealed':
      if (!hand.concealed.length) return unchanged;
      return finishHandChange(state, { ...hand, concealed: [] }, { feedback: { type: 'concealed-cleared' } });
    case 'create-meld': {
      if (hand.melds.length >= 4) return finishHandChange(state, 'meld-limit');
      const meld: Meld = { id: edit.id, type: edit.meldType, tiles: [] };
      return finishHandChange(state, { ...hand, melds: [...hand.melds, meld] }, {
        activeMeldId: meld.id,
        feedback: { type: 'meld-created', meldType: meld.type },
      });
    }
    case 'remove-meld': {
      const melds = hand.melds.filter((meld) => meld.id !== edit.meldId);
      if (melds.length === hand.melds.length) return unchanged;
      return finishHandChange(state, { ...hand, melds }, { activeMeldId: activeMeldId === edit.meldId ? null : activeMeldId });
    }
    case 'change-meld-type': {
      const target = hand.melds.find((meld) => meld.id === edit.meldId);
      if (!target || target.type === edit.meldType) return unchanged;
      const melds = hand.melds.map((meld) => meld === target ? { ...meld, type: edit.meldType } : meld);
      return finishHandChange(state, { ...hand, melds });
    }
  }
}
