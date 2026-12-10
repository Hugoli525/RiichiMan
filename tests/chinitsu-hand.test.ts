import { expect, it, vi } from 'vitest';
import { analyzeChinitsuHand, generateChinitsuPuzzle } from '../src/features/chinitsu-practice/chinitsuPuzzle';

const ranks = (hand: string) => Array.from(hand, Number);

it('ranks discards by remaining copies, including waits absent from the original hand', () => {
  const puzzle = analyzeChinitsuHand(ranks('12245556678999'))!;

  // After discarding 2, drawing 3 gives 123 + 456 + 55 + 678 + 999.
  expect(puzzle.discards.slice(0, 2)).toEqual([
    { rank: 1, waits: [{ rank: 2, copies: 2 }, { rank: 5, copies: 1 }], total: 3 },
    { rank: 2, waits: [{ rank: 3, copies: 4 }], total: 4 },
  ]);
  expect(puzzle.discards.find(({ rank }) => rank === 3)).toBeUndefined();
  expect(puzzle.discards.find(({ rank }) => rank === 4)).toEqual({ rank: 4, waits: [], total: 0 });
  expect(puzzle.bestTotal).toBe(4);
});

it('recognizes a wait that completes Seven Pairs', () => {
  const puzzle = analyzeChinitsuHand(ranks('12233445577788'))!;
  expect(puzzle.discards.find(({ rank }) => rank === 7)).toEqual({
    rank: 7, waits: [{ rank: 1, copies: 3 }], total: 3,
  });
});

it('gives each tied best discard the same winning total', () => {
  const puzzle = analyzeChinitsuHand(ranks('11233355677888'))!;
  expect(puzzle.bestTotal).toBe(3);
  expect(puzzle.discards.filter(({ total }) => total === puzzle.bestTotal).map(({ rank }) => rank)).toEqual([1, 2]);
});

it.each([
  ['a completed standard shape', '11123445678999'],
  ['completed Seven Pairs', '11223344557788'],
  ['a hand with no possible one-draw win', '11222244578889'],
  ['a hand with five copies of one rank', '11111234567899'],
])('rejects %s', (_description, hand) => {
  expect(analyzeChinitsuHand(ranks(hand))).toBeNull();
});

it('generates a different solvable hand even when repeated draws produce the same tiles', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const first = generateChinitsuPuzzle();
    const second = generateChinitsuPuzzle(first.hand);
    expect(second.hand).not.toEqual(first.hand);
    for (const puzzle of [first, second]) {
      expect(puzzle.hand).toHaveLength(14);
      expect(puzzle.bestTotal).toBeGreaterThan(0);
      expect(puzzle.discards.every(({ rank, waits }) => waits.every((wait) => wait.rank !== rank))).toBe(true);
    }
  } finally {
    random.mockRestore();
  }
});
