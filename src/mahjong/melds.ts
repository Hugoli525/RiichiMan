import { getTile } from './tiles';
import type { HandTile } from './hand';
import { formatMessage, type Translate } from '../i18n/messages';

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

export function validateMeld(meld: Meld, t: Translate = formatMessage): string[] {
  const expected = meldSize(meld.type);
  if (meld.tiles.length === expected + 1) return [t('This meld has one extra tile.')];
  if (meld.tiles.length !== expected)
    return [t('{meld} requires {expected} tiles (currently {count}).', {
      meld: t(meld.type), expected, count: meld.tiles.length,
    })];
  const tiles = meld.tiles.map(({ tileId }) => getTile(tileId));
  if (tiles.some((tile) => !tile)) return [t('This meld contains an unknown tile.')];

  if (meld.type === 'chi') {
    const numbered = tiles.filter((tile) => tile!.group !== 'Honors');
    if (numbered.length !== 3) return [t('Chi can only use suited tiles, not honors.')];
    if (new Set(numbered.map((tile) => tile!.group)).size !== 1)
      return [t('Chi tiles must all be from the same suit.')];
    const ranks = numbered.map((tile) => Number(tile!.face)).sort((a, b) => a - b);
    if (new Set(ranks).size !== 3 || ranks[1] !== ranks[0]! + 1 || ranks[2] !== ranks[1]! + 1) {
      return [t('Chi must contain three consecutive ranks in one suit.')];
    }
  } else if (new Set(tiles.map((tile) => tile!.copyType)).size !== 1) {
    return [t('{meld} must contain identical tiles.', { meld: t(meldLabel(meld.type)) })];
  }
  return [];
}

export function expectedConcealedTileCount(meldCount: number): number {
  return Math.max(0, 14 - 3 * meldCount);
}
