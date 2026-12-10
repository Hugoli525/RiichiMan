import { enumerateDecompositions, isSevenPairs } from '../../mahjong/handShapes';

export const TILE_RANKS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const handSize = 14;
const copiesPerRank = 4;

interface Wait {
  rank: number;
  copies: number;
}

interface DiscardAnswer {
  rank: number;
  waits: Wait[];
  total: number;
}

export interface ChinitsuPuzzle {
  hand: number[];
  discards: DiscardAnswer[];
  bestTotal: number;
}

function isWinning(counts: Map<string, number>) {
  return isSevenPairs(counts, 0) || enumerateDecompositions(counts, 4).length > 0;
}

export function analyzeChinitsuHand(hand: readonly number[]): ChinitsuPuzzle | null {
  if (hand.length !== handSize) return null;

  // Any numbered suit has the same shapes. Use manzu identities for the shape checks.
  const counts = new Map<string, number>();
  for (const rank of hand) {
    if (!Number.isInteger(rank) || rank < 1 || rank > 9) return null;
    const type = `m${rank}`;
    const copies = (counts.get(type) ?? 0) + 1;
    if (copies > copiesPerRank) return null;
    counts.set(type, copies);
  }
  if (isWinning(counts)) return null;

  const discards: DiscardAnswer[] = [];
  for (const rank of TILE_RANKS) {
    const type = `m${rank}`;
    const inHand = counts.get(type);
    if (!inHand) continue;

    const afterDiscard = new Map(counts);
    if (inHand === 1) afterDiscard.delete(type);
    else afterDiscard.set(type, inHand - 1);

    const waits: Wait[] = [];
    for (const waitRank of TILE_RANKS) {
      const waitType = `m${waitRank}`;
      const copies = copiesPerRank - (counts.get(waitType) ?? 0);
      if (copies === 0 || waitRank === rank) continue;

      const afterDraw = new Map(afterDiscard);
      afterDraw.set(waitType, (afterDraw.get(waitType) ?? 0) + 1);
      if (isWinning(afterDraw)) waits.push({ rank: waitRank, copies });
    }

    discards.push({ rank, waits, total: waits.reduce((total, wait) => total + wait.copies, 0) });
  }

  const bestTotal = Math.max(...discards.map((discard) => discard.total));
  if (bestTotal === 0) return null;

  return { hand: [...hand].sort((first, second) => first - second), discards, bestTotal };
}

export function generateChinitsuPuzzle(previousHand?: readonly number[]): ChinitsuPuzzle {
  const previous = previousHand?.join('');
  for (let attempt = 0; attempt < 40; attempt++) {
    const wall = TILE_RANKS.flatMap((rank) => Array<number>(copiesPerRank).fill(rank));
    const hand = Array.from({ length: handSize }, () => {
      const index = Math.floor(Math.random() * wall.length);
      return wall.splice(index, 1)[0]!;
    });
    const puzzle = analyzeChinitsuHand(hand);
    if (puzzle && puzzle.hand.join('') !== previous) return puzzle;
  }

  // Bound the time spent on random draws. Reversing the ranks preserves the fallback's waits.
  const fallback = [1, 2, 2, 4, 5, 5, 5, 6, 6, 7, 8, 9, 9, 9];
  const hand = fallback.join('') === previous ? fallback.map((rank) => 10 - rank) : fallback;
  return analyzeChinitsuHand(hand)!;
}
