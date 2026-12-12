export type TileGroup = 'Manzu' | 'Pinzu' | 'Souzu' | 'Honors';

export interface TileDefinition {
  /** Unique palette identifier; red fives have their own id. */
  id: string;
  /** Physical tile identity for the four-copy limit; shared by red and regular fives. */
  copyType: string;
  group: TileGroup;
  face: string;
  label: string;
  imageSrc: string;
  red?: boolean;
}

export const MAX_TILE_COPIES = 4;

export function countTileIdentities(tileIds: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const id of tileIds) {
    const tile = getTile(id);
    if (tile) counts.set(tile.copyType, (counts.get(tile.copyType) ?? 0) + 1);
  }
  return counts;
}

export function hasAvailableTileCopy(tileIds: readonly string[], tile: TileDefinition): boolean {
  return (countTileIdentities(tileIds).get(tile.copyType) ?? 0) < MAX_TILE_COPIES;
}

const tileAssetFile: Record<string, string> = {
  east: 'Ton.svg',
  south: 'Nan.svg',
  west: 'Shaa.svg',
  north: 'Pei.svg',
  white: 'Haku.svg',
  green: 'Hatsu.svg',
  red: 'Chun.svg',
};

function tileImageSrc(id: string) {
  return `/tiles/${tileAssetFile[id] ?? id}`;
}

const numberedTile = (suit: 'm' | 'p' | 's', group: TileGroup, number: number): TileDefinition => ({
  id: `${suit}${number}`,
  copyType: `${suit}${number}`,
  group,
  face: String(number),
  label: `${number} ${suit === 'm' ? 'Man' : suit === 'p' ? 'Pin' : 'Sou'}`,
  imageSrc: tileImageSrc(`${suit === 'm' ? 'Man' : suit === 'p' ? 'Pin' : 'Sou'}${number}.svg`),
});

const numberedSuit = (suit: 'm' | 'p' | 's', group: TileGroup): TileDefinition[] =>
  Array.from({ length: 9 }, (_, index) => numberedTile(suit, group, index + 1));

export const TILE_GROUPS: { name: TileGroup; tiles: TileDefinition[] }[] = [
  {
    name: 'Manzu',
    tiles: [
      ...numberedSuit('m', 'Manzu').filter((tile) => Number(tile.face) < 5),
      {
        id: 'm5',
        copyType: 'm5',
        group: 'Manzu',
        face: '5',
        label: '5 Man',
        imageSrc: tileImageSrc('Man5.svg'),
      },
      {
        id: 'm5r',
        copyType: 'm5',
        group: 'Manzu',
        face: '5',
        label: 'Red 5 Man',
        imageSrc: tileImageSrc('Man5-Dora.svg'),
        red: true,
      },
      ...numberedSuit('m', 'Manzu').filter((tile) => Number(tile.face) > 5),
    ],
  },
  {
    name: 'Pinzu',
    tiles: [
      ...numberedSuit('p', 'Pinzu').filter((tile) => Number(tile.face) < 5),
      {
        id: 'p5',
        copyType: 'p5',
        group: 'Pinzu',
        face: '5',
        label: '5 Pin',
        imageSrc: tileImageSrc('Pin5.svg'),
      },
      {
        id: 'p5r',
        copyType: 'p5',
        group: 'Pinzu',
        face: '5',
        label: 'Red 5 Pin',
        imageSrc: tileImageSrc('Pin5-Dora.svg'),
        red: true,
      },
      ...numberedSuit('p', 'Pinzu').filter((tile) => Number(tile.face) > 5),
    ],
  },
  {
    name: 'Souzu',
    tiles: [
      ...numberedSuit('s', 'Souzu').filter((tile) => Number(tile.face) < 5),
      {
        id: 's5',
        copyType: 's5',
        group: 'Souzu',
        face: '5',
        label: '5 Sou',
        imageSrc: tileImageSrc('Sou5.svg'),
      },
      {
        id: 's5r',
        copyType: 's5',
        group: 'Souzu',
        face: '5',
        label: 'Red 5 Sou',
        imageSrc: tileImageSrc('Sou5-Dora.svg'),
        red: true,
      },
      ...numberedSuit('s', 'Souzu').filter((tile) => Number(tile.face) > 5),
    ],
  },
  {
    name: 'Honors',
    tiles: [
      ...[
        ['east', '東', 'East wind'],
        ['south', '南', 'South wind'],
        ['west', '西', 'West wind'],
        ['north', '北', 'North wind'],
        ['white', '白', 'White dragon'],
        ['green', '發', 'Green dragon'],
        ['red', '中', 'Red dragon'],
      ].map(([id, face, label]) => ({
        id: id!,
        copyType: id!,
        group: 'Honors' as const,
        face: face!,
        label: label!,
        imageSrc: tileImageSrc(id!),
      })),
    ],
  },
];

export const ALL_TILES = TILE_GROUPS.flatMap((group) => group.tiles);

export function getTile(tileId: string): TileDefinition | undefined {
  return ALL_TILES.find((tile) => tile.id === tileId);
}
