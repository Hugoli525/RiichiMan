import { getTile } from '../tiles';
import type { HandTile } from '../hand';

export type MeldType = 'chi' | 'pon' | 'daiminkan' | 'ankan';

export interface Meld {
  id: string;
  type: MeldType;
  tiles: HandTile[];
}

export const meldSize = (type: MeldType) => (type === 'daiminkan' || type === 'ankan' ? 4 : 3);

export const meldLabel = (type: MeldType) => {
  if (type === 'chi') return 'Chi';
  if (type === 'pon') return 'Pon';
  if (type === 'ankan') return 'Ankan';
  return 'Daiminkan';
};

export function validateMeld(meld: Meld): string[] {
  const expected = meldSize(meld.type);
  if (meld.tiles.length === expected + 1) return ['This meld has one extra tile.'];
  if (meld.tiles.length !== expected)
    return [`${meld.type} requires ${expected} tiles (currently ${meld.tiles.length}).`];
  const tiles = meld.tiles.map(({ tileId }) => getTile(tileId));
  if (tiles.some((tile) => !tile)) return ['This meld contains an unknown tile.'];

  if (meld.type === 'chi') {
    const numbered = tiles.filter((tile) => tile!.group !== 'Honors');
    if (numbered.length !== 3) return ['Chi can only use suited tiles, not honors.'];
    if (new Set(numbered.map((tile) => tile!.group)).size !== 1)
      return ['Chi tiles must all be from the same suit.'];
    const ranks = numbered.map((tile) => Number(tile!.face)).sort((a, b) => a - b);
    if (new Set(ranks).size !== 3 || ranks[1] !== ranks[0]! + 1 || ranks[2] !== ranks[1]! + 1) {
      return ['Chi must contain three consecutive ranks in one suit.'];
    }
  } else if (new Set(tiles.map((tile) => tile!.copyType)).size !== 1) {
    return [`${meldLabel(meld.type)} must contain identical tiles.`];
  }
  return [];
}

export function expectedConcealedTileCount(meldCount: number): number {
  return Math.max(0, 14 - 3 * meldCount);
}
