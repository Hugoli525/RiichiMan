import { describe, expect, it } from 'vitest';
import { createHandTile } from '../src/mahjong/hand';
import { editHand, emptyHandEditor, type HandEdit } from '../src/mahjong/state';

const wallTile = (tileId: string): HandEdit => ({ type: 'add-wall-tile', tile: createHandTile(tileId) });

describe('hand tile limits', () => {
  it('allows at most four of a tile type, including red fives', () => {
    let editor = emptyHandEditor();
    for (const tileId of ['m5r', 'm5', 'm5', 'm5']) {
      editor = editHand(editor, wallTile(tileId)).state;
    }

    expect(editor.hand.concealed).toHaveLength(4);
    expect(editHand(editor, wallTile('m5r')).feedback)
      .toEqual({ type: 'rejected', reason: 'duplicate-red-five' });
    expect(editHand(editor, wallTile('m5')).feedback)
      .toEqual({ type: 'rejected', reason: 'copy-limit' });
    expect(editHand(editor, wallTile('m6')).state.hand.concealed).toHaveLength(5);
  });

  it('rejects unknown tiles without changing the hand', () => {
    const state = emptyHandEditor();
    expect(editHand(state, wallTile('joker'))).toEqual({
      state,
      invalidateScore: false,
      feedback: { type: 'rejected', reason: 'unknown-tile' },
    });
  });

  it('allows only one physical red five of a suit', () => {
    const { state } = editHand(emptyHandEditor(), wallTile('p5r'));
    expect(editHand(state, wallTile('p5r')).feedback)
      .toEqual({ type: 'rejected', reason: 'duplicate-red-five' });
    expect(editHand(state, wallTile('p5')).state.hand.concealed).toHaveLength(2);
  });
});

describe('hand updates', () => {
  it('adds, removes one instance, and clears tiles predictably', () => {
    const first = editHand(emptyHandEditor(), wallTile('east')).state;
    const second = editHand(first, wallTile('east')).state;
    const remaining = editHand(second, {
      type: 'remove-tile', group: null, instanceId: second.hand.concealed[0]!.instanceId,
    }).state;

    expect(second.hand.concealed).toHaveLength(2);
    expect(remaining.hand.concealed).toEqual([second.hand.concealed[1]]);
    expect(editHand(remaining, { type: 'clear-concealed' }).state.hand.concealed).toEqual([]);
  });

  const placements: { label: string; edit: HandEdit }[] = [
    { label: 'a tap', edit: wallTile('m3') },
    { label: 'a wall tile drop', edit: { type: 'place-tile', tile: createHandTile('m3'), group: 'chi' } },
    { label: 'a tile move', edit: { type: 'move-tile', instanceId: 'three', from: null, to: 'chi' } },
  ];

  it.each(placements)('returns the wall to the Concealed hand when $label fills the active Meld', ({ edit }) => {
    const state = {
      ...emptyHandEditor(),
      activeMeldId: 'chi',
      hand: {
        concealed: [{ tileId: 'm3', instanceId: 'three' }],
        melds: [{ id: 'chi', type: 'chi' as const, tiles: [
          { tileId: 'm1', instanceId: 'one' }, { tileId: 'm2', instanceId: 'two' },
        ] }],
      },
    };

    const filled = editHand(state, edit);

    expect(filled.state.activeMeldId).toBeNull();
    expect(filled.state.hand.melds[0]?.tiles.map(({ tileId }) => tileId)).toEqual(['m1', 'm2', 'm3']);
    expect(filled.invalidateScore).toBe(true);
    expect(editHand(filled.state, wallTile('m4')).state.hand.concealed.at(-1)?.tileId)
      .toBe('m4');
  });

  it('invalidates the score only if a drop changes the tile order', () => {
    const state = {
      ...emptyHandEditor(),
      hand: {
        concealed: [
          { tileId: 'm1', instanceId: 'one' }, { tileId: 'm2', instanceId: 'two' }, { tileId: 'm3', instanceId: 'three' },
        ],
        melds: [],
      },
    };
    const move = { type: 'move-tile', from: null, to: null, instanceId: 'two' } as const;

    expect(editHand(state, { ...move, insertion: { targetInstanceId: 'three', placement: 'before' } })).toEqual({
      state,
      invalidateScore: false,
    });

    const reordered = editHand(state, { ...move, insertion: { targetInstanceId: 'three', placement: 'after' } });
    expect(reordered.invalidateScore).toBe(true);
    expect(reordered.state.hand.concealed.at(-1)?.tileId).toBe('m2');
  });
});
