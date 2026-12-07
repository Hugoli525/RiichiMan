import { getTile, type TileDefinition } from './tiles';

export interface HandTile {
  instanceId: string;
  tileId: string;
}

type TileRejection = 'unknown-tile' | 'copy-limit' | 'duplicate-red-five';

function countCopies(hand: HandTile[], tile: TileDefinition): number {
  return hand.reduce((count, item) => {
    const existingTile = getTile(item.tileId);
    return count + (existingTile?.copyType === tile.copyType ? 1 : 0);
  }, 0);
}

export function checkTileAdmission(hand: HandTile[], tileId: string): 'ok' | TileRejection {
  const tile = getTile(tileId);
  if (!tile) return 'unknown-tile';
  if (tile.red && hand.some((item) => item.tileId === tile.id)) return 'duplicate-red-five';
  return countCopies(hand, tile) >= 4 ? 'copy-limit' : 'ok';
}

export function newInstanceId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`;
}

export function createHandTile(tileId: string): HandTile {
  return { tileId, instanceId: newInstanceId(tileId) };
}

export function removeTile(hand: HandTile[], instanceId: string): HandTile[] {
  const remaining = hand.filter((tile) => tile.instanceId !== instanceId);
  return remaining.length === hand.length ? hand : remaining;
}
