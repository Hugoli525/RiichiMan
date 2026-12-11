import { describe, expect, it } from 'vitest';
import { createHandTile, type HandTile } from '../src/mahjong/hand';
import { expectedConcealedTileCount, meldSize, validateMeld, type Meld } from '../src/mahjong/melds';
import { editHand, emptyHandEditor, type HandEdit, type HandState } from '../src/mahjong/state';
import { validateAndScore, type ScoreContext } from '../src/mahjong/scoring';

const handTiles = (ids: string[]): HandTile[] =>
  ids.map((tileId, index) => ({ instanceId: `${tileId}-${index}`, tileId }));
const meld = (id: string, type: Meld['type'], ids: string[]): Meld => ({ id, type, tiles: handTiles(ids) });
const editTiles = (hand: HandState, edit: HandEdit) => editHand({ ...emptyHandEditor(), hand }, edit).state.hand;
const baseContext = (winningTileId: string): ScoreContext => ({
  winningTileId,
  method: 'ron',
  seatWind: 'south',
  roundWind: 'east',
  riichi: 'none',
  ippatsu: false,
  tenhou: false,
  chiihou: false,
  rinshan: false,
  chankan: false,
  haitei: false,
  houtei: false,
  doraIndicators: [],
  uraIndicators: [],
});
const thirteenOrphansHand: HandState = {
  concealed: handTiles([
    'm1', 'm9', 'p1', 'p9', 's1', 's9', 'east', 'south', 'west', 'north', 'white', 'green', 'red', 'east',
  ]),
  melds: [],
};
const sevenHonorPairsHand: HandState = {
  concealed: handTiles(['east', 'south', 'west', 'north', 'white', 'green', 'red'].flatMap((tileId) => [tileId, tileId])),
  melds: [],
};

describe('open melds', () => {
  it('validates chi, pon, daiminkan, and ankan shapes', () => {
    expect(validateMeld(meld('chi', 'chi', ['m1', 'm2', 'm3']))).toEqual([]);
    expect(validateMeld(meld('pon', 'pon', ['m5r', 'm5', 'm5']))).toEqual([]);
    expect(validateMeld(meld('kan', 'daiminkan', ['east', 'east', 'east', 'east']))).toEqual([]);
    expect(validateMeld(meld('ankan', 'ankan', ['m5r', 'm5', 'm5', 'm5']))).toEqual([]);
    expect(validateMeld(meld('honor-chi', 'chi', ['east', 'south', 'west']))[0]).toMatch(/honors/i);
    expect(validateMeld(meld('mixed-chi', 'chi', ['m1', 'p2', 'm3']))[0]).toMatch(/same suit/i);
    expect(validateMeld(meld('gap-chi', 'chi', ['s1', 's2', 's4']))[0]).toMatch(/consecutive/i);
    expect(validateMeld(meld('bad-pon', 'pon', ['p2', 'p3', 'p4']))[0]).toMatch(/identical/i);
    expect(validateMeld(meld('short-kan', 'daiminkan', ['east', 'east', 'east']))[0]).toMatch(/requires 4/i);
    expect(meldSize('ankan')).toBe(4);
  });

  it('uses one meld group for a kan when computing concealed tile count', () => {
    expect(expectedConcealedTileCount(0)).toBe(14);
    expect(expectedConcealedTileCount(1)).toBe(11);
    expect(expectedConcealedTileCount(2)).toBe(8);
    expect(expectedConcealedTileCount(4)).toBe(2);
  });

  it('updates the target concealed count as declared melds are added and removed', () => {
    let state = editTiles(emptyHandEditor().hand, { type: 'create-meld', meldType: 'daiminkan', id: 'kan' });
    expect(expectedConcealedTileCount(state.melds.length)).toBe(11);
    state = editTiles(state, { type: 'remove-meld', meldId: 'kan' });
    expect(expectedConcealedTileCount(state.melds.length)).toBe(14);
  });

  it('counts copies across the concealed hand and melds, including red fives', () => {
    const editor = {
      ...emptyHandEditor(),
      hand: { concealed: handTiles(['m5r', 'm5', 'm5']), melds: [meld('m', 'pon', [])] },
    };
    const { state } = editHand(editor, { type: 'place-tile', group: 'm', tile: createHandTile('m5') });
    expect(state.hand.melds[0]?.tiles).toHaveLength(1);
    expect(editHand(state, { type: 'add-wall-tile', tile: createHandTile('m5') })).toEqual({
      state,
      invalidateScore: false,
      feedback: { type: 'rejected', reason: 'copy-limit' },
    });
  });

  it('prevents a second red five from being placed in another meld', () => {
    const state = {
      ...emptyHandEditor(),
      hand: { concealed: handTiles(['s5r']), melds: [meld('p', 'pon', [])] },
    };
    expect(editHand(state, { type: 'place-tile', group: 'p', tile: createHandTile('s5r') })).toEqual({
      state,
      invalidateScore: false,
      feedback: { type: 'rejected', reason: 'duplicate-red-five' },
    });
  });

  it('keeps a red five face-up by default when building an ankan', () => {
    let { state } = editHand(emptyHandEditor(), { type: 'create-meld', meldType: 'ankan', id: 'a' });
    for (const tileId of ['m5r', 'm5', 'm5', 'm5']) {
      state = editHand(state, { type: 'add-wall-tile', tile: createHandTile(tileId) }).state;
    }
    expect(state.hand.melds[0]?.tiles.map((tile) => tile.tileId)).toEqual(['m5', 'm5r', 'm5', 'm5']);
  });

  it('keeps the red five visible when a transfer completes an Ankan after a positional wall drop', () => {
    const five = createHandTile('m5');
    const redFive = createHandTile('m5r');
    const partial = editTiles({ concealed: [five], melds: [meld('a', 'ankan', ['m5', 'm5'])] }, {
      type: 'place-tile',
      group: 'a',
      tile: redFive,
      insertion: { targetInstanceId: 'm5-0', placement: 'before' },
    });
    expect(partial.melds[0]?.tiles[0]).toBe(redFive);

    const complete = editTiles(partial, { type: 'move-tile', from: null, to: 'a', instanceId: five.instanceId });
    expect(complete.melds[0]?.tiles.slice(1, 3)).toContain(redFive);
  });

  it('honors a positional wall drop at the end of an Ankan that shows every tile face', () => {
    const redFive = createHandTile('p5r');
    const { melds } = editTiles({ concealed: [], melds: [meld('a', 'ankan', ['m5', 'm5', 'm5'])] }, {
      type: 'place-tile',
      group: 'a',
      tile: redFive,
      insertion: { targetInstanceId: 'm5-2', placement: 'after' },
    });
    expect(melds[0]?.tiles.at(-1)).toBe(redFive);
  });

  it('reorders tiles within the Concealed hand and within a full Meld', () => {
    let state: HandState = {
      concealed: handTiles(['m1', 'm2', 'm3']),
      melds: [meld('p', 'pon', ['p4', 'p4', 'p4'])],
    };
    state = editTiles(state, {
      type: 'move-tile',
      from: null,
      to: null,
      instanceId: 'm1-0',
      insertion: { targetInstanceId: 'm3-2', placement: 'after' },
    });
    state = editTiles(state, {
      type: 'move-tile',
      from: 'p',
      to: 'p',
      instanceId: 'p4-0',
      insertion: { targetInstanceId: 'p4-2', placement: 'after' },
    });
    expect(state.concealed.map((tile) => tile.tileId)).toEqual(['m2', 'm3', 'm1']);
    expect(state.melds[0]?.tiles.map((tile) => tile.instanceId)).toEqual(['p4-1', 'p4-2', 'p4-0']);
  });

  it('moves an existing tile across groups while preserving its identity and drop position', () => {
    const state: HandState = {
      concealed: handTiles(['m5r', 'm5']),
      melds: [meld('p', 'pon', ['m5', 'm5']), meld('q', 'chi', ['m4', 'm6'])],
    };
    const moving = state.concealed[0]!;
    const intoPon = editTiles(state, {
      type: 'move-tile',
      from: null,
      to: 'p',
      instanceId: moving.instanceId,
      insertion: { targetInstanceId: 'm5-1', placement: 'before' },
    });
    expect(intoPon.melds[0]?.tiles[1]).toBe(moving);
    expect(intoPon.concealed).not.toContain(moving);

    const intoChi = editTiles(intoPon, {
      type: 'move-tile',
      from: 'p',
      to: 'q',
      instanceId: moving.instanceId,
    });
    expect(intoChi.melds[1]?.tiles.at(-1)).toBe(moving);
    const backToHand = editTiles(intoChi, {
      type: 'move-tile',
      from: 'q',
      to: null,
      instanceId: moving.instanceId,
    });
    expect(backToHand.concealed.at(-1)).toBe(moving);
    expect(backToHand.melds[1]?.tiles).not.toContain(moving);
  });

  it('keeps the source intact when the destination Meld is full', () => {
    const state: HandState = {
      concealed: handTiles(['m1']),
      melds: [meld('p', 'pon', ['p4', 'p4', 'p4'])],
    };
    const editor = { ...emptyHandEditor(), hand: state };
    expect(editHand(editor, { type: 'move-tile', from: null, to: 'p', instanceId: 'm1-0' })).toEqual({
      state: editor,
      invalidateScore: false,
      feedback: { type: 'rejected', reason: 'meld-full' },
    });
  });
});

describe('winning structure and scoring', () => {
  it('rejects a four-tile Meld that has been changed to Pon', () => {
    const state: HandState = {
      concealed: handTiles(['p2', 'p3', 'p4', 's2', 's3', 's4', 'p5', 'p5', 'p5', 's6', 's6']),
      melds: [meld('kan', 'daiminkan', ['m1', 'm1', 'm1', 'm1'])],
    };
    const updated = editTiles(state, { type: 'change-meld-type', meldId: 'kan', meldType: 'pon' });
    expect(updated.melds[0]?.tiles).toBe(state.melds[0]?.tiles);
    expect(validateAndScore(updated, baseContext('s4'))).toMatchObject({
      legalWin: false,
      messages: ['Meld 1: This meld has one extra tile.'],
    });
  });

  it('scores a closed pinfu hand by ron and exposes its fu and payment', () => {
    const state: HandState = {
      concealed: handTiles([
        'm1',
        'm2',
        'm3',
        'p2',
        'p3',
        'p4',
        's4',
        's5',
        's6',
        's6',
        's7',
        's8',
        'p7',
        'p7',
      ]),
      melds: [],
    };
    const result = validateAndScore(state, baseContext('m1'));
    expect(result).toMatchObject({
      tileCountComplete: true,
      structurallyComplete: true,
      legalWin: true,
      han: 1,
      fu: 30,
      payments: { ron: 1000, total: 1000 },
    });
    expect(result.yaku.map((yaku) => yaku.name)).toContain('Pinfu');
  });

  it('chooses the sequence placement when it preserves Sanankou on ron', () => {
    const state: HandState = {
      concealed: handTiles([
        'm2', 'm2', 'm2', 'm2', 'm3', 'm4', 'p5', 'p5', 'p5', 's7', 's7', 's7', 'east', 'east',
      ]),
      melds: [],
    };

    const result = validateAndScore(state, { ...baseContext('m2'), riichi: 'riichi' });

    expect(result).toMatchObject({
      yaku: [{ name: 'Riichi', han: 1 }, { name: 'Sanankou', han: 2 }],
      fu: 50,
      payments: { ron: 6400, total: 6400 },
    });
    expect(result.fuBreakdown.filter((item) => item.name.endsWith('triplet'))).toEqual([
      { name: 'Concealed triplet', fu: 4 },
      { name: 'Concealed triplet', fu: 4 },
      { name: 'Concealed triplet', fu: 4 },
    ]);
  });

  it('awards open-triplet fu when ron must complete the triplet', () => {
    const state: HandState = {
      concealed: handTiles([
        'm2', 'm2', 'm2', 'm3', 'm4', 'm5', 'p5', 'p5', 'p5', 's7', 's7', 's7', 'east', 'east',
      ]),
      melds: [],
    };

    const result = validateAndScore(state, { ...baseContext('m2'), riichi: 'riichi' });

    expect(result).toMatchObject({
      yaku: [{ name: 'Riichi', han: 1 }],
      fu: 50,
      payments: { ron: 1600, total: 1600 },
    });
    expect(result.fuBreakdown).toContainEqual({ name: 'Open triplet', fu: 2 });
  });

  it('reports a complete shape separately when scoring inputs are missing', () => {
    const state: HandState = {
      concealed: handTiles([
        'm1',
        'm2',
        'm3',
        'p2',
        'p3',
        'p4',
        's4',
        's5',
        's6',
        's6',
        's7',
        's8',
        'p7',
        'p7',
      ]),
      melds: [],
    };
    const result = validateAndScore(state, baseContext('missing-tile'));
    expect(result.structurallyComplete).toBe(true);
    expect(result.legalWin).toBe(false);
    expect(result.messages[0]).toMatch(/winning tile/i);
  });

  it('scores open tanyao and open sanshoku at reduced han values', () => {
    const state: HandState = {
      concealed: handTiles(['p2', 'p3', 'p4', 's2', 's3', 's4', 'm6', 'm7', 'm8', 'p5', 'p5']),
      melds: [meld('open', 'chi', ['m2', 'm3', 'm4'])],
    };
    const result = validateAndScore(state, baseContext('m8'));
    expect(result.structurallyComplete).toBe(true);
    expect(result.legalWin).toBe(true);
    expect(result.yaku).toContainEqual({ name: 'Tanyao', han: 1 });
    expect(result.yaku).toContainEqual({ name: 'Sanshoku Doujun', han: 1 });
    expect(result.han).toBe(2);
    expect(result.fu).toBe(30);
    expect(result.payments?.ron).toBe(2000);
  });

  it('treats ankan as a concealed kan for closed-hand riichi and fu', () => {
    const state: HandState = {
      concealed: handTiles(['p2', 'p3', 'p4', 's2', 's3', 's4', 'p5', 'p5', 'p5', 's6', 's6']),
      melds: [meld('closed-kan', 'ankan', ['m1', 'm1', 'm1', 'm1'])],
    };
    const result = validateAndScore(state, { ...baseContext('s4'), riichi: 'riichi' });
    expect(result.legalWin).toBe(true);
    expect(result.yaku).toContainEqual({ name: 'Riichi', han: 1 });
    expect(result.fu).toBe(70);
    expect(result.fuBreakdown).toContainEqual({ name: 'Concealed kan (terminal/honor)', fu: 32 });
  });

  it.each([
    ['pon', 'm5', 'Open triplet', 2],
    ['pon', 'm1', 'Open triplet (terminal/honor)', 4],
    ['daiminkan', 'm5', 'Open kan', 8],
    ['daiminkan', 'm1', 'Open kan (terminal/honor)', 16],
    ['ankan', 'm5', 'Concealed kan', 16],
    ['ankan', 'm1', 'Concealed kan (terminal/honor)', 32],
    [null, 'm5', 'Concealed triplet', 4],
    [null, 'm1', 'Concealed triplet (terminal/honor)', 8],
  ] as const)('scores set fu for %s of %s', (meldType, tileId, name, fu) => {
    const concealedIds = ['p2', 'p3', 'p4', 's2', 's3', 's4', 'p5', 'p5', 'p5', 's6', 's6'];
    const setTiles = Array<string>(meldType ? meldSize(meldType) : 3).fill(tileId);
    const state: HandState = {
      concealed: handTiles(meldType ? concealedIds : [...concealedIds, ...setTiles]),
      melds: meldType ? [meld('set', meldType, setTiles)] : [],
    };

    const result = validateAndScore(state, { ...baseContext('s4'), houtei: true });

    expect(result.legalWin).toBe(true);
    expect(result.fuBreakdown).toContainEqual({ name, fu });
  });

  it('rejects first-turn yakuman context when an ankan was declared', () => {
    const state: HandState = {
      concealed: handTiles(['p2', 'p3', 'p4', 's2', 's3', 's4', 'p5', 'p5', 'p5', 's6', 's6']),
      melds: [meld('closed-kan', 'ankan', ['m1', 'm1', 'm1', 'm1'])],
    };
    const result = validateAndScore(state, {
      ...baseContext('s4'),
      method: 'tsumo',
      seatWind: 'east',
      tenhou: true,
    });
    expect(result.legalWin).toBe(false);
    expect(result.messages).toContain(
      'Tenhou requires the dealer to win by tsumo on a closed first-turn hand without a declared kan.',
    );
  });

  it('distinguishes a complete shape with dora from a legal win with yaku', () => {
    const state: HandState = {
      concealed: handTiles([
        'p4',
        'p5r',
        'p6',
        's3',
        's4',
        's5',
        'm7',
        'm8',
        'm9',
        'east',
        'east',
        'm1',
        'm2',
        'm3',
      ]),
      melds: [],
    };
    const result = validateAndScore(state, { ...baseContext('m3'), doraIndicators: ['m8'] });
    expect(result.structurallyComplete).toBe(true);
    expect(result.legalWin).toBe(false);
    expect(result.messages[0]).toMatch(/no yaku.*Dora alone/i);
  });

  it('rejects incomplete concealed counts and invalid melds before scoring', () => {
    const state: HandState = {
      concealed: handTiles(['m1', 'm2']),
      melds: [meld('bad', 'chi', ['m1', 'p2', 'm3'])],
    };
    const result = validateAndScore(state, baseContext('m1'));
    expect(result.legalWin).toBe(false);
    expect(result.messages.join(' ')).toMatch(/same suit/i);
    expect(result.messages.join(' ')).toMatch(/needs 11 concealed tiles/i);
  });

  it('recognizes thirteen orphans as a yakuman', () => {
    const result = validateAndScore(thirteenOrphansHand, baseContext('east'));
    expect(result).toMatchObject({ structurallyComplete: true, legalWin: true, limit: 'Yakuman', han: 13 });
    expect(result.yaku.map((yaku) => yaku.name)).toContain('Thirteen Orphans');
  });

  it.each([
    ['Tenhou', { seatWind: 'east', tenhou: true }, { dealer: 16000, total: 48000 }],
    ['Chiihou', { seatWind: 'south', chiihou: true }, { dealer: 16000, nonDealer: 8000, total: 32000 }],
  ] as const)('lists %s with Thirteen Orphans and pays one yakuman', (name, firstTurn, payments) => {
    const result = validateAndScore(thirteenOrphansHand, {
      ...baseContext('east'),
      ...firstTurn,
      method: 'tsumo',
    });

    expect(result).toMatchObject({ legalWin: true, han: 13, limit: 'Yakuman', payments });
    expect(result.yaku.map((yaku) => yaku.name).sort()).toEqual([name, 'Thirteen Orphans']);
  });

  it.each([
    ['ron', { ron: 32000, total: 32000 }],
    ['tsumo', { dealer: 16000, nonDealer: 8000, total: 32000 }],
  ] as const)('scores Seven Pairs of all honors as Tsuuiisou by %s', (method, payments) => {
    const result = validateAndScore(sevenHonorPairsHand, { ...baseContext('red'), method });

    expect(result).toMatchObject({
      legalWin: true,
      selectedShape: 'Seven Pairs',
      yaku: [{ name: 'Tsuuiisou', han: 13, yakuman: true }],
      limit: 'Yakuman',
      fu: null,
      payments,
    });
    expect(result.cap).toBeUndefined();
  });

  it('scores Seven Pairs with ordinary yaku at 25 fu', () => {
    const state: HandState = {
      concealed: handTiles(['east', 'east', 'south', 'south', 'west', 'west', 'north', 'north',
        'white', 'white', 'green', 'green', 'm1', 'm1']),
      melds: [],
    };

    expect(validateAndScore(state, baseContext('m1'))).toMatchObject({
      legalWin: true,
      selectedShape: 'Seven Pairs',
      han: 7,
      fu: 25,
      limit: 'Haneman',
      payments: { ron: 12000, total: 12000 },
    });
  });

  it('chooses the higher-paying Ryanpeikou shape when Seven Pairs also fits', () => {
    const state: HandState = {
      concealed: handTiles([
        'm1', 'm1', 'm2', 'm2', 'm3', 'm3', 'p4', 'p4', 'p5', 'p5', 'p6', 'p6', 's7', 's7',
      ]),
      melds: [],
    };

    expect(validateAndScore(state, baseContext('m1'))).toMatchObject({
      selectedShape: 'Four sets and a pair',
      yaku: [{ name: 'Pinfu', han: 1 }, { name: 'Ryanpeikou', han: 3 }],
      fu: 30,
      payments: { ron: 8000, total: 8000 },
    });
  });

  it('lists Tenhou with Tsuuiisou in Seven Pairs and pays one yakuman', () => {
    const result = validateAndScore(sevenHonorPairsHand, {
      ...baseContext('red'),
      method: 'tsumo',
      seatWind: 'east',
      tenhou: true,
    });

    expect(result).toMatchObject({
      legalWin: true,
      selectedShape: 'Seven Pairs',
      han: 13,
      limit: 'Yakuman',
      payments: { dealer: 16000, total: 48000 },
    });
    expect(result.yaku.map((yaku) => yaku.name).sort()).toEqual(['Tenhou', 'Tsuuiisou']);
  });

  it('lists Daisangen and Tsuuiisou and pays one yakuman', () => {
    const state: HandState = {
      concealed: handTiles([
        'white', 'white', 'white', 'green', 'green', 'green', 'red', 'red', 'red',
        'east', 'east', 'east', 'south', 'south',
      ]),
      melds: [],
    };

    const result = validateAndScore(state, baseContext('east'));

    expect(result).toMatchObject({
      legalWin: true,
      han: 13,
      fu: null,
      limit: 'Yakuman',
      payments: { ron: 32000, total: 32000 },
    });
    expect(result.yaku.map((yaku) => yaku.name).sort()).toEqual(['Daisangen', 'Tsuuiisou']);
  });

  it('chooses the interpretation with the most yakuman when payments tie', () => {
    const state: HandState = {
      // 234/345/345/666/22 earns Chiihou. 222/333/444/666/55 also earns Suuankou.
      concealed: handTiles(['s2', 's2', 's2', 's3', 's3', 's3', 's4', 's4', 's4', 's5', 's5', 's6', 's6', 's6']),
      melds: [],
    };

    const result = validateAndScore(state, { ...baseContext('s5'), method: 'tsumo', chiihou: true });

    expect(result.payments).toEqual({ dealer: 16000, nonDealer: 8000, total: 32000 });
    expect(result.yaku.map((yaku) => yaku.name).sort()).toEqual(['Chiihou', 'Suuankou']);
  });

  it('validates indicator copies against the hand and ignores ura dora without riichi', () => {
    const state: HandState = {
      concealed: handTiles(['m2', 'm2', 'm3', 'm3', 'm4', 'm4', 'm5', 'm5r',
        'm6', 'm6', 'm7', 'm7', 'm8', 'm8']),
      melds: [],
    };
    const context = { ...baseContext('m2'), doraIndicators: ['m5', 'm5'], uraIndicators: ['m5'] };

    expect(validateAndScore(state, context).legalWin).toBe(true);
    expect(validateAndScore(state, { ...context, riichi: 'riichi', uraIndicators: [] }).legalWin).toBe(true);
    expect(validateAndScore(state, { ...context, riichi: 'riichi' })).toMatchObject({
      structurallyComplete: true,
      legalWin: false,
      messages: ['More than four copies of 5 Man are present across the hand, melds, and indicators.'],
    });
  });

  it.each([
    { bonus: 'dora', indicators: { doraIndicators: ['m1'] } },
    { bonus: 'ura dora', indicators: { uraIndicators: ['m1'] } },
  ])('counts $bonus toward the Sanbaiman cap at 13 or more han', ({ indicators }) => {
    const state: HandState = {
      concealed: handTiles(['m2', 'm2', 'm3', 'm3', 'm4', 'm4', 'm5', 'm5',
        'm6', 'm6', 'm7', 'm7', 'm8', 'm8']),
      melds: [],
    };

    expect(validateAndScore(state, { ...baseContext('m2'), riichi: 'riichi', ...indicators })).toMatchObject({
      legalWin: true,
      han: 14,
      limit: 'Sanbaiman',
      cap: 'sanbaiman',
      payments: { ron: 24000, total: 24000 },
    });
  });

  it('uses the selected double-wind pair fu rule and rounds fu upward', () => {
    const state: HandState = {
      concealed: handTiles([
        'm1',
        'm2',
        'm3',
        'p2',
        'p3',
        'p4',
        's4',
        's5',
        's6',
        's6',
        's7',
        's8',
        'east',
        'east',
      ]),
      melds: [],
    };
    const result = validateAndScore(state, {
      ...baseContext('m1'),
      seatWind: 'east',
      roundWind: 'east',
      riichi: 'riichi',
    });
    expect(result.legalWin).toBe(true);
    expect(result.fu).toBe(40);
    expect(result.fuBreakdown).toContainEqual({ name: 'Value pair', fu: 2 });
  });

  it('applies the Mangan thresholds at 4 han 30 fu and 3 han 60 fu', () => {
    const fourHan: HandState = {
      concealed: handTiles([
        'm2',
        'm3',
        'm4',
        'p3',
        'p4',
        'p5',
        's4',
        's5',
        's6',
        'm6',
        'm7',
        'm8',
        'p5',
        'p5',
      ]),
      melds: [],
    };
    const fourHanResult = validateAndScore(fourHan, {
      ...baseContext('m8'),
      riichi: 'riichi',
      doraIndicators: ['m7'],
    });
    expect(fourHanResult).toMatchObject({
      legalWin: true,
      han: 4,
      fu: 30,
      limit: 'Mangan',
      payments: { ron: 8000 },
    });

    const threeHan: HandState = {
      concealed: handTiles([
        'm1',
        'm1',
        'm1',
        'east',
        'east',
        'east',
        'white',
        'white',
        'white',
        's4',
        's5',
        's6',
        'p5',
        'p5',
      ]),
      melds: [],
    };
    const threeHanResult = validateAndScore(threeHan, { ...baseContext('p5'), roundWind: 'south' });
    expect(threeHanResult).toMatchObject({
      legalWin: true,
      han: 3,
      fu: 60,
      limit: 'Mangan',
      payments: { ron: 8000 },
    });
  });
});

describe('situational yaku validation', () => {
  const concealedIds = ['p3', 'p4', 'p5r', 's2', 's3', 's4', 'm6', 'm7', 'm8', 'p7', 'p7'];
  const closedHand: HandState = {
    concealed: handTiles([...concealedIds, 'm2', 'm3', 'm4']),
    melds: [],
  };
  const context = baseContext('p5r');
  const chankanCopyError = /Chankan requires the winning tile to be the only copy/;
  const kanRequired = 'Rinshan Kaihou requires a declared kan (Ankan or Daiminkan).';
  const withKan = (type: 'ankan' | 'daiminkan'): HandState => ({
    concealed: handTiles(concealedIds),
    melds: [meld('kan', type, ['m1', 'm1', 'm1', 'm1'])],
  });

  it('allows Chankan with a single winning tile copy and Ippatsu', () => {
    const result = validateAndScore(closedHand, {
      ...context,
      chankan: true,
      riichi: 'riichi',
      ippatsu: true,
    });

    expect(result.legalWin).toBe(true);
    expect(result.yaku).toContainEqual({ name: 'Chankan', han: 1 });
    expect(result.yaku).toContainEqual({ name: 'Ippatsu', han: 1 });
  });

  it.each([
    {
      location: 'concealed hand',
      state: { concealed: handTiles([...concealedIds, 'p5', 'p6', 'p7']), melds: [] },
    },
    {
      location: 'declared Chi',
      state: { concealed: handTiles(concealedIds), melds: [meld('chi', 'chi', ['p5', 'p6', 'p7'])] },
    },
  ])('rejects Chankan with a regular copy of a red winning five in the $location', ({ state }) => {
    expect(validateAndScore(state, { ...context, chankan: true })).toMatchObject({
      structurallyComplete: true,
      legalWin: false,
      messages: expect.arrayContaining([expect.stringMatching(chankanCopyError)]),
    });
  });

  it('allows the robbed tile to fill a missing orphan in Thirteen Orphans', () => {
    expect(validateAndScore(thirteenOrphansHand, { ...baseContext('red'), chankan: true })).toMatchObject({
      legalWin: true,
      limit: 'Yakuman',
      yaku: [{ name: 'Thirteen Orphans', han: 13, yakuman: true }],
    });
  });

  it('rejects Chankan when the robbed tile would form the pair in Thirteen Orphans', () => {
    expect(validateAndScore(thirteenOrphansHand, { ...baseContext('east'), chankan: true })).toMatchObject({
      structurallyComplete: true,
      legalWin: false,
      messages: expect.arrayContaining([expect.stringMatching(chankanCopyError)]),
    });
  });

  it.each([
    { label: 'no melds', state: closedHand },
    {
      label: 'four copies of a tile identity in the concealed hand',
      state: { concealed: handTiles([...concealedIds, 'p5', 'p5', 'p5']), melds: [] },
    },
    {
      label: 'a declared Pon',
      state: { concealed: handTiles(concealedIds), melds: [meld('pon', 'pon', ['m1', 'm1', 'm1'])] },
    },
  ])('rejects Rinshan Kaihou with $label', ({ state }) => {
    expect(validateAndScore(state, { ...context, method: 'tsumo', rinshan: true })).toMatchObject({
      structurallyComplete: true,
      legalWin: false,
      messages: expect.arrayContaining([kanRequired]),
    });
  });

  it.each(['ankan', 'daiminkan'] as const)('awards Rinshan Kaihou with a declared %s', (type) => {
    const result = validateAndScore(withKan(type), { ...context, method: 'tsumo', rinshan: true });

    expect(result.legalWin).toBe(true);
    expect(result.yaku).toContainEqual({ name: 'Rinshan Kaihou', han: 1 });
  });

  it.each([
    { name: 'Riichi', riichi: 'riichi', han: 1 },
    { name: 'Double Riichi', riichi: 'double-riichi', han: 2 },
  ] as const)('allows $name with Rinshan Kaihou after an Ankan', ({ name, riichi, han }) => {
    const result = validateAndScore(withKan('ankan'), {
      ...context,
      method: 'tsumo',
      rinshan: true,
      riichi,
    });

    expect(result.legalWin).toBe(true);
    expect(result.yaku).toContainEqual({ name, han });
    expect(result.yaku).toContainEqual({ name: 'Rinshan Kaihou', han: 1 });
  });

  it('rejects Ippatsu when Rinshan Kaihou follows an Ankan after Riichi', () => {
    const result = validateAndScore(withKan('ankan'), {
      ...context,
      method: 'tsumo',
      rinshan: true,
      riichi: 'riichi',
      ippatsu: true,
    });

    expect(result).toMatchObject({
      legalWin: false,
      messages: expect.arrayContaining([
        'Rinshan Kaihou cannot be combined with Ippatsu because declaring a kan ends Ippatsu.',
      ]),
    });
  });

  describe.each([
    ['Tenhou', { seatWind: 'east', tenhou: true }],
    ['Chiihou', { seatWind: 'south', chiihou: true }],
  ] as const)('%s', (yaku, firstTurn) => {
    const firstTurnContext = { ...context, method: 'tsumo', ...firstTurn } as const;

    it('scores an eligible first-turn win as yakuman', () => {
      const result = validateAndScore(closedHand, firstTurnContext);

      expect(result.legalWin).toBe(true);
      expect(result.yaku).toContainEqual({ name: yaku, han: 13, yakuman: true });
    });

    it.each([
      ['Rinshan Kaihou', { rinshan: true }],
      ['Haitei', { haitei: true }],
      ['Houtei', { houtei: true }],
      ['Riichi', { riichi: 'riichi' }],
      ['Double Riichi', { riichi: 'double-riichi' }],
    ] as const)('rejects the %s combination and names both yaku', (conflict, selection) => {
      expect(validateAndScore(closedHand, { ...firstTurnContext, ...selection })).toMatchObject({
        structurallyComplete: true,
        legalWin: false,
        messages: expect.arrayContaining([`${yaku} cannot be combined with ${conflict}.`]),
      });
    });
  });

  it('names Haitei and Rinshan Kaihou when both are selected', () => {
    const result = validateAndScore(withKan('ankan'), { ...context, method: 'tsumo', haitei: true, rinshan: true });
    expect(result).toMatchObject({
      legalWin: false,
      messages: expect.arrayContaining(['Haitei cannot be combined with Rinshan Kaihou.']),
    });
  });

  it('names Houtei and Chankan when both are selected', () => {
    expect(validateAndScore(closedHand, { ...context, houtei: true, chankan: true })).toMatchObject({
      legalWin: false,
      messages: expect.arrayContaining(['Houtei cannot be combined with Chankan.']),
    });
  });
});
