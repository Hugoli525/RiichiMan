import { describe, expect, it } from 'vitest';
import { addTile, clearHand, countCopies, removeTile, type HandTile } from '../src/hand';
import { getTile } from '../src/tiles';

describe('hand tile limits', () => {
  it('allows at most four of a tile type, including red fives', () => {
    let hand: HandTile[] = [];
    for (const tileId of ['m5r', 'm5', 'm5', 'm5']) {
      const result = addTile(hand, tileId);
      expect(result.added).toBe(true);
      hand = result.hand;
    }

    expect(countCopies(hand, getTile('m5')!)).toBe(4);
    expect(addTile(hand, 'm5r')).toMatchObject({ added: false, reason: 'duplicate-red-five' });
    expect(addTile(hand, 'm5')).toMatchObject({ added: false, reason: 'copy-limit' });
    expect(addTile(hand, 'm6').added).toBe(true);
  });

  it('rejects unknown tiles without changing the hand', () => {
    const hand: HandTile[] = [];
    expect(addTile(hand, 'joker')).toEqual({ hand, added: false, reason: 'unknown-tile' });
  });

  it('allows only one physical red five of a suit', () => {
    const first = addTile([], 'p5r');
    expect(first.added).toBe(true);
    expect(addTile(first.hand, 'p5r')).toMatchObject({ added: false, reason: 'duplicate-red-five' });
    expect(addTile(first.hand, 'p5').added).toBe(true);
  });
});

describe('hand updates', () => {
  it('adds, removes one instance, and clears tiles predictably', () => {
    const first = addTile([], 'east');
    const second = addTile(first.hand, 'east');
    expect(second.hand).toHaveLength(2);
    expect(removeTile(second.hand, second.hand[0]!.instanceId)).toEqual([second.hand[1]]);
    expect(clearHand()).toEqual([]);
  });
});
