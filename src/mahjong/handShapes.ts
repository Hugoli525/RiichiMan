import { getTile, type TileDefinition } from '../tiles';

export type SetGroup = {
  kind: 'sequence' | 'triplet' | 'kan';
  copyType: string;
  open: boolean;
  source: 'hand' | 'meld';
};

export interface Decomposition {
  sets: SetGroup[];
  pair: string;
}

export const suitCode = (tile: TileDefinition) => tile.id[0];
export const tileRank = (tile: TileDefinition) => Number(tile.face);

function typeSortKey(copyType: string) {
  if (copyType[0] === 'm' || copyType[0] === 'p' || copyType[0] === 's')
    return `${copyType[0]}${String(Number(copyType.slice(1))).padStart(2, '0')}`;
  return `z${copyType}`;
}

export function getTypeTile(copyType: string) {
  return (
    getTile(copyType) ??
    (copyType === 'm5'
      ? getTile('m5r')
      : copyType === 'p5'
        ? getTile('p5r')
        : copyType === 's5'
          ? getTile('s5r')
          : undefined)
  );
}

export function enumerateDecompositions(counts: Map<string, number>, neededSets: number): Decomposition[] {
  const results: Decomposition[] = [];
  const types = [...counts.keys()].sort((a, b) => typeSortKey(a).localeCompare(typeSortKey(b)));

  const walk = (sets: SetGroup[], pair: string | null) => {
    const next = types.find((type) => (counts.get(type) ?? 0) > 0);
    if (!next) {
      if (sets.length === neededSets && pair) results.push({ sets, pair });
      return;
    }

    const count = counts.get(next)!;
    if (!pair && count >= 2) {
      counts.set(next, count - 2);
      walk(sets, next);
      counts.set(next, count);
    }
    if (sets.length < neededSets && count >= 3) {
      counts.set(next, count - 3);
      walk([...sets, { kind: 'triplet', copyType: next, open: false, source: 'hand' }], pair);
      counts.set(next, count);
    }

    const tile = getTypeTile(next);
    if (sets.length < neededSets && tile && tile.group !== 'Honors') {
      const rank = tileRank(tile);
      const sameSuit = tile.group;
      const sequenceTypes = [rank, rank + 1, rank + 2].map((value) => `${suitCode(tile)}${value}`);
      if (
        rank <= 7 &&
        sequenceTypes.every((type) => type === next || (counts.get(type) ?? 0) > 0) &&
        sequenceTypes.every((type) => getTypeTile(type)?.group === sameSuit)
      ) {
        for (const type of sequenceTypes) counts.set(type, (counts.get(type) ?? 0) - 1);
        walk([...sets, { kind: 'sequence', copyType: next, open: false, source: 'hand' }], pair);
        for (const type of sequenceTypes) counts.set(type, (counts.get(type) ?? 0) + 1);
      }
    }
  };

  walk([], null);
  return results;
}

export function isSevenPairs(counts: ReadonlyMap<string, number>, meldCount: number) {
  return meldCount === 0 && counts.size === 7 && [...counts.values()].every((count) => count === 2);
}
