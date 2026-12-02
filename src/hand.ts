import { getTile, type TileDefinition } from './tiles';

export interface HandTile {
  instanceId: string;
  tileId: string;
}

export type AddTileResult =
  | { hand: HandTile[]; added: true }
  | { hand: HandTile[]; added: false; reason: 'unknown-tile' | 'copy-limit' | 'duplicate-red-five' };

export function countCopies(hand: HandTile[], tile: TileDefinition): number {
  return hand.reduce((count, item) => {
    const existingTile = getTile(item.tileId);
    return count + (existingTile?.copyType === tile.copyType ? 1 : 0);
  }, 0);
}

export function addTile(hand: HandTile[], tileId: string): AddTileResult {
  const tile = getTile(tileId);
  if (!tile) return { hand, added: false, reason: 'unknown-tile' };
  if (tile.red && hand.some((item) => item.tileId === tile.id))
    return { hand, added: false, reason: 'duplicate-red-five' };
  if (countCopies(hand, tile) >= 4) return { hand, added: false, reason: 'copy-limit' };

  return {
    hand: [
      ...hand,
      {
        instanceId: `${tileId}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`}`,
        tileId,
      },
    ],
    added: true,
  };
}

export function removeTile(hand: HandTile[], instanceId: string): HandTile[] {
  return hand.filter((tile) => tile.instanceId !== instanceId);
}

export function clearHand(): HandTile[] {
  return [];
}
