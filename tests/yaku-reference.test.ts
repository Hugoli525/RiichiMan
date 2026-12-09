import { expect, it } from 'vitest';
import type { HandTile } from '../src/hand';
import type { Meld } from '../src/mahjong/melds';
import { validateAndScore } from '../src/mahjong/scoring';
import { yakuSections } from '../src/mahjong/yakuReference';

const picturedWinningTiles: Readonly<Partial<Record<string, string>>> = {
  Pinfu: 's8',
  Sanankou: 'm4',
  Toitoi: 's7',
  Suuankou: 'south',
};

const illustratedYaku = yakuSections.flatMap(({ value, entries }) =>
  entries.flatMap(({ name, example }) => example.hand ? [{ name, value, groups: example.hand }] : []),
);

it.each(illustratedYaku)('illustrates a complete winning hand for $name', ({ name, value, groups }) => {
  const concealed: HandTile[] = [];
  const melds: Meld[] = [];

  groups.forEach((group, groupIndex) => {
    const tiles = group.map(({ id }, tileIndex) => ({ tileId: id, instanceId: `${groupIndex}-${tileIndex}` }));
    if (tiles.length === 4) melds.push({ id: `kan-${groupIndex}`, type: 'ankan', tiles });
    else concealed.push(...tiles);
  });

  const specifiedTile = picturedWinningTiles[name];
  const winningTiles = specifiedTile ? [specifiedTile] : [...new Set(concealed.map(({ tileId }) => tileId))];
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
