import { expect, it } from 'vitest';
import type { HandTile } from '../src/mahjong/hand';
import type { Meld } from '../src/mahjong/melds';
import { validateAndScore } from '../src/mahjong/scoring';
import { yakuSections } from '../src/features/yaku-reference/yakuReferenceData';

const illustratedYaku = yakuSections.flatMap(({ value, entries }) =>
  entries.flatMap(({ name, example }) => example.hand ? [{ name, value, hand: example.hand }] : []),
);

it.each(illustratedYaku)('illustrates a complete winning hand for $name', ({ name, value, hand }) => {
  const concealed: HandTile[] = [];
  const melds: Meld[] = [];

  hand.groups.forEach(({ kind, tiles }, groupIndex) => {
    const handTiles = tiles.map(({ id }, tileIndex) => ({ tileId: id, instanceId: `${groupIndex}-${tileIndex}` }));
    if (kind === 'kan') melds.push({ id: `kan-${groupIndex}`, type: 'ankan', tiles: handTiles });
    else concealed.push(...handTiles);
  });

  const winningTiles = hand.winningTile ? [hand.winningTile.id] : [...new Set(concealed.map(({ tileId }) => tileId))];
  const earnedYaku = winningTiles.flatMap((winningTileId) => {
    const result = validateAndScore({ concealed, melds }, {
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
    return result.legalWin ? result.yaku : [];
  });

  expect(earnedYaku).toContainEqual(expect.objectContaining(value === 'Yakuman'
    ? { name, yakuman: true }
    : { name, han: value }));
});
