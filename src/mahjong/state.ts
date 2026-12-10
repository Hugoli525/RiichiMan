import { ALL_TILES, getTile } from './tiles';
import { checkTileAdmission, type HandTile, removeTile } from './hand';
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
  | { type: 'place-tile'; group: TileGroupId; tile: HandTile; insertion?: TileInsertion }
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
  | { type: 'set-auto-order'; enabled: boolean }
  | { type: 'select-winning-tile'; tileId: string };

const tileWallPositions = new Map(ALL_TILES.map((tile, index) => [tile.id, index]));

function orderConcealed(hand: HandState): HandState {
  const position = (tile: HandTile) => tileWallPositions.get(tile.tileId) ?? ALL_TILES.length;
  const concealed = [...hand.concealed].sort((first, second) => position(first) - position(second));
  return concealed.every((tile, index) => tile === hand.concealed[index]) ? hand : { ...hand, concealed };
}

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

function placeRedFiveFaceUp(type: MeldType, tiles: HandTile[], preserveInsertion: boolean) {
  if (type !== 'ankan' || tiles.length < 2) return tiles;
  const complete = tiles.length === meldSize(type);
  if (preserveInsertion && !complete) return tiles;

  const redFiveIndex = tiles.findIndex((tile) => getTile(tile.tileId)?.red);
  if (redFiveIndex < 0 || redFiveIndex === 1 || (complete && redFiveIndex === 2)) return tiles;
  const [redFive] = tiles.splice(redFiveIndex, 1);
  tiles.splice(1, 0, redFive!);
  return tiles;
}

function tilesInGroup(state: HandState, group: TileGroupId) {
  return group === null ? state.concealed : state.melds.find(({ id }) => id === group)?.tiles;
}

function insertTile(tiles: HandTile[], tile: HandTile, insertion?: TileInsertion): HandTile[] | null {
  if (!insertion) return [...tiles, tile];
  const targetIndex = tiles.findIndex((item) => item.instanceId === insertion.targetInstanceId);
  if (targetIndex < 0) return null;
  const index = targetIndex + (insertion.placement === 'after' ? 1 : 0);
  return [...tiles.slice(0, index), tile, ...tiles.slice(index)];
}

function tileGroupIsFull(state: HandState, group: TileGroupId) {
  if (group === null) return false;
  const meld = state.melds.find(({ id }) => id === group);
  return !meld || meld.tiles.length >= meldSize(meld.type);
}

function moveTile(state: HandState, action: Extract<HandEdit, { type: 'move-tile' }>): HandState | EditRejection {
  const { instanceId, from, to, insertion } = action;
  if (from !== to && tileGroupIsFull(state, to)) return 'meld-full';
  const source = tilesInGroup(state, from);
  const destination = tilesInGroup(state, to);
  const tile = source?.find((item) => item.instanceId === instanceId);
  if (!source || !destination || !tile) return state;

  const updatedDestination = from === to
    ? insertion && reorderTiles(source, instanceId, insertion.targetInstanceId, insertion.placement)
    : insertTile(destination, tile, insertion);
  if (!updatedDestination || updatedDestination === source) return state;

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

function addTileToGroup(state: HandState, tile: HandTile, group: TileGroupId, insertion?: TileInsertion): HandState | EditRejection {
  const allTiles = [...state.concealed, ...state.melds.flatMap((meld) => meld.tiles)];
  const admission = checkTileAdmission(allTiles, tile.tileId);
  if (admission !== 'ok') return admission;
  if (tileGroupIsFull(state, group)) return 'meld-full';

  const destination = tilesInGroup(state, group);
  const tiles = destination && insertTile(destination, tile, insertion);
  if (!tiles) return state;
  if (group === null) return { ...state, concealed: tiles };
  return {
    ...state,
    melds: state.melds.map((meld) => meld.id === group
      ? { ...meld, tiles: placeRedFiveFaceUp(meld.type, tiles, insertion !== undefined) }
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
  autoOrder: boolean;
}

export type HandEditFeedback =
  | { type: 'rejected'; reason: EditRejection }
  | { type: 'tile-added'; tileId: string; destination: TileGroupId }
  | { type: 'meld-created'; meldType: MeldType }
  | { type: 'concealed-cleared' }
  | { type: 'tile-dropped-outside' };

export function emptyHandEditor(autoOrder = false): HandEditorState {
  return { hand: { concealed: [], melds: [] }, winningTileId: '', activeMeldId: null, autoOrder };
}

interface HandEditResult {
  state: HandEditorState;
  invalidateScore: boolean;
  feedback?: HandEditFeedback;
}

function finishHandChange(
  state: HandEditorState,
  hand: HandState | EditRejection,
  { activeMeldId = state.activeMeldId, autoOrder = state.autoOrder, placedIn = null, feedback }: {
    activeMeldId?: TileGroupId;
    autoOrder?: boolean;
    placedIn?: TileGroupId;
    feedback?: HandEditFeedback;
  } = {},
): HandEditResult {
  const unchanged = { state, invalidateScore: false };
  if (typeof hand === 'string') return { ...unchanged, feedback: { type: 'rejected', reason: hand } };
  const updatedHand = autoOrder && (!state.autoOrder || hand.concealed !== state.hand.concealed)
    ? orderConcealed(hand)
    : hand;
  if (updatedHand === state.hand) {
    return autoOrder === state.autoOrder ? unchanged : { ...unchanged, state: { ...state, autoOrder } };
  }

  const filledActiveMeld = placedIn !== null && placedIn === activeMeldId && tileGroupIsFull(updatedHand, placedIn);
  const winningTileId = updatedHand.concealed.some((tile) => tile.tileId === state.winningTileId) ? state.winningTileId : '';
  return {
    state: { hand: updatedHand, winningTileId, activeMeldId: filledActiveMeld ? null : activeMeldId, autoOrder },
    invalidateScore: true,
    feedback,
  };
}

export function editHand(state: HandEditorState, edit: HandEdit): HandEditResult {
  const { hand, activeMeldId, winningTileId } = state;
  const unchanged = { state, invalidateScore: false };

  switch (edit.type) {
    case 'set-auto-order':
      return finishHandChange(state, hand, { autoOrder: edit.enabled });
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
      const insertion = edit.type === 'place-tile' ? edit.insertion : undefined;
      return finishHandChange(state, addTileToGroup(hand, edit.tile, group, insertion), {
        placedIn: group,
        feedback: { type: 'tile-added', tileId: edit.tile.tileId, destination: group },
      });
    }
    case 'move-tile':
      if (state.autoOrder && edit.from === null && edit.to === null) return unchanged;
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
