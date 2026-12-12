import { countTileIdentities, getTile, MAX_TILE_COPIES, type TileDefinition } from './tiles';
import { formatMessage, type Translate } from '../i18n/messages';
import { enumerateDecompositions, getTypeTile, isSevenPairs, suitCode, tileRank, type Decomposition, type SetGroup } from './handShapes';
import { handTileIds, type HandState } from './state';
import { expectedConcealedTileCount, meldSize, validateMeld } from './melds';

export type Wind = 'east' | 'south' | 'west' | 'north';
export type WinMethod = 'ron' | 'tsumo';
export type RiichiState = 'none' | 'riichi' | 'double-riichi';
export const MAX_INDICATORS_PER_ROW = 5;

export interface ScoreContext {
  winningTileId: string;
  method: WinMethod;
  seatWind: Wind;
  roundWind: Wind;
  riichi: RiichiState;
  ippatsu: boolean;
  tenhou: boolean;
  chiihou: boolean;
  rinshan: boolean;
  chankan: boolean;
  haitei: boolean;
  houtei: boolean;
  doraIndicators: string[];
  uraIndicators: string[];
}

export interface YakuResult {
  name: string;
  han: number;
  yakuman?: boolean;
}
export interface FuItem {
  name: string;
  fu: number;
}
export interface Payments {
  ron?: number;
  dealer?: number;
  nonDealer?: number;
  total: number;
}
export interface ScoreResult {
  tileCountComplete: boolean;
  structurallyComplete: boolean;
  legalWin: boolean;
  messages: string[];
  yaku: YakuResult[];
  han: number;
  fu: number | null;
  fuBreakdown: FuItem[];
  limit: string | null;
  cap?: 'yakuman' | 'sanbaiman';
  payments: Payments | null;
  method: WinMethod;
  dealer: boolean;
  selectedShape?: string;
}

type WaitType = 'pair' | 'shanpon' | 'ryanmen' | 'kanchan' | 'penchan';

interface WinningInterpretationFacts {
  pair: string;
  wait: WaitType;
  groups: readonly SetGroup[];
}

const windIds: Wind[] = ['east', 'south', 'west', 'north'];
const dragonIds = ['white', 'green', 'red'];
const roundFu = (value: number) => Math.ceil(value / 10) * 10;
const isTerminalOrHonor = (tile: TileDefinition) =>
  tile.group === 'Honors' || [1, 9].includes(Number(tile.face));
const isSimple = (tile: TileDefinition) =>
  tile.group !== 'Honors' && Number(tile.face) > 1 && Number(tile.face) < 9;

function isClosedHand(state: HandState) {
  return state.melds.every((meld) => meld.type === 'ankan');
}

function activeIndicators(context: ScoreContext): string[] {
  return context.riichi === 'none' ? context.doraIndicators : [...context.doraIndicators, ...context.uraIndicators];
}

function isKokushi(counts: Map<string, number>, meldCount: number) {
  if (meldCount !== 0 || counts.size !== 13) return false;
  let pair = false;
  for (const type of counts.keys()) {
    const tile = getTypeTile(type);
    if (!tile || !isTerminalOrHonor(tile)) return false;
    const count = counts.get(type)!;
    if (count > 2) return false;
    if (count === 2) pair = true;
  }
  return pair && [...counts.values()].reduce((sum, count) => sum + count, 0) === 14;
}

function meldGroups(state: HandState): SetGroup[] {
  return state.melds.map((meld) => {
    const tiles = meld.tiles.map(({ tileId }) => getTile(tileId)!);
    const representative =
      meld.type === 'chi' ? [...tiles].sort((a, b) => tileRank(a) - tileRank(b))[0]! : tiles[0]!;
    return {
      kind:
        meld.type === 'chi'
          ? 'sequence'
          : meld.type === 'daiminkan' || meld.type === 'ankan'
            ? 'kan'
            : 'triplet',
      copyType: representative.copyType,
      open: meld.type !== 'ankan',
      source: 'meld',
    };
  });
}

function waitFor(decomposition: Decomposition, winningType: string, setIndex?: number): WaitType | null {
  if (setIndex === undefined) return decomposition.pair === winningType ? 'pair' : null;
  const set = decomposition.sets[setIndex];
  if (!set) return null;
  if (set.kind === 'triplet' || set.kind === 'kan') return set.copyType === winningType ? 'shanpon' : null;
  const start = getTypeTile(set.copyType);
  const winning = getTypeTile(winningType);
  if (!start || !winning || start.group !== winning.group) return null;
  const ranks = [tileRank(start), tileRank(start) + 1, tileRank(start) + 2];
  const winRank = tileRank(winning);
  if (!ranks.includes(winRank)) return null;
  if (winRank === ranks[1]) return 'kanchan';
  if ((winRank === 3 && ranks[0] === 1) || (winRank === 7 && ranks[0] === 7)) return 'penchan';
  return 'ryanmen';
}

function doraCount(state: HandState, indicatorIds: string[]) {
  const physical = handTileIds(state)
    .map((id) => getTile(id))
    .filter((tile): tile is TileDefinition => Boolean(tile));
  const indicatorTypes = indicatorIds
    .map((id) => getTile(id))
    .filter((tile): tile is TileDefinition => Boolean(tile))
    .map((tile) => doraSuccessor(tile));
  return physical.reduce(
    (count, tile) =>
      count + (tile.red ? 1 : 0) + indicatorTypes.filter((type) => type === tile.copyType).length,
    0,
  );
}

function doraSuccessor(tile: TileDefinition): string {
  if (tile.group !== 'Honors') {
    const rank = tileRank(tile) === 9 ? 1 : tileRank(tile) + 1;
    return `${suitCode(tile)}${rank}`;
  }
  const order = windIds.includes(tile.id as Wind) ? windIds : dragonIds;
  const index = order.indexOf(tile.id);
  return order[(index + 1) % order.length]!;
}

function valuePairFu(pair: string, context: ScoreContext) {
  if (dragonIds.includes(pair)) return 2;
  if (pair === context.seatWind && pair === context.roundWind) return 2;
  let fu = 0;
  if (pair === context.seatWind) fu += 2;
  if (pair === context.roundWind) fu += 2;
  return fu;
}

function firstTurnYakuman(context: ScoreContext): YakuResult[] {
  if (context.tenhou) return [{ name: 'Tenhou', han: 13, yakuman: true }];
  if (context.chiihou) return [{ name: 'Chiihou', han: 13, yakuman: true }];
  return [];
}

function identifyYaku(
  { pair, wait, groups }: WinningInterpretationFacts,
  state: HandState,
  context: ScoreContext,
  special: 'chiitoi' | null,
): YakuResult[] {
  const concealed = isClosedHand(state);
  const physicalTiles = handTileIds(state)
    .map((id) => getTile(id))
    .filter((tile): tile is TileDefinition => Boolean(tile));
  const tiles = physicalTiles;
  const yaku: YakuResult[] = [];
  const add = (name: string, han: number) => yaku.push({ name, han });
  const pairTile = getTypeTile(pair)!;
  const sequenceGroups = groups.filter((group) => group.kind === 'sequence');
  const tripletGroups = groups.filter((group) => group.kind !== 'sequence');
  const concealedTriplets = tripletGroups.filter((group) => !group.open).length;

  if (context.riichi === 'double-riichi') add('Double Riichi', 2);
  else if (context.riichi === 'riichi') add('Riichi', 1);
  if (context.ippatsu && context.riichi !== 'none') add('Ippatsu', 1);
  if (context.method === 'tsumo' && concealed) add('Menzen Tsumo', 1);
  if (context.rinshan) add('Rinshan Kaihou', 1);
  if (context.chankan) add('Chankan', 1);
  if (context.haitei) add('Haitei', 1);
  if (context.houtei) add('Houtei', 1);

  if (tiles.every(isSimple)) add('Tanyao', 1);
  for (const honorId of [...dragonIds, ...windIds]) {
    const setCount = groups.filter((group) => group.kind !== 'sequence' && group.copyType === honorId).length;
    if (!setCount) continue;
    const honorName =
      honorId === 'white'
        ? 'White Dragon'
        : honorId === 'green'
          ? 'Green Dragon'
          : honorId === 'red'
            ? 'Red Dragon'
            : `${honorId[0]!.toUpperCase()}${honorId.slice(1)} Wind`;
    if (dragonIds.includes(honorId)) add(honorName, 1);
    if (honorId === context.seatWind) add('Seat Wind', 1);
    if (honorId === context.roundWind) add('Round Wind', 1);
  }

  if (special === 'chiitoi') add('Seven Pairs', 2);
  if (
    concealed &&
    special === null &&
    sequenceGroups.length === 4 &&
    valuePairFu(pair, context) === 0 &&
    wait === 'ryanmen'
  )
    add('Pinfu', 1);

  const sequenceCounts = new Map<string, number>();
  for (const group of sequenceGroups)
    sequenceCounts.set(group.copyType, (sequenceCounts.get(group.copyType) ?? 0) + 1);
  const duplicatePairs = [...sequenceCounts.values()].reduce((sum, count) => sum + Math.floor(count / 2), 0);
  if (concealed && special === null && duplicatePairs >= 2) add('Ryanpeikou', 3);
  else if (concealed && special === null && duplicatePairs === 1) add('Iipeikou', 1);

  const sequenceRanksBySuit = new Map<string, Set<number>>();
  for (const group of sequenceGroups) {
    const tile = getTypeTile(group.copyType)!;
    const suit = suitCode(tile);
    const rank = tileRank(tile);
    const ranks = sequenceRanksBySuit.get(suit) ?? new Set<number>();
    ranks.add(rank);
    sequenceRanksBySuit.set(suit, ranks);
  }
  const rankSets = Array.from({ length: 7 }, (_, index) => index + 1).map(
    (start) =>
      new Set(
        sequenceGroups
          .filter((group) => Number(group.copyType.slice(1)) === start)
          .map((group) => group.copyType[0]),
      ),
  );
  if (rankSets.some((suits) => ['m', 'p', 's'].every((suit) => suits.has(suit))))
    add('Sanshoku Doujun', concealed ? 2 : 1);
  if (['m', 'p', 's'].some((suit) => [1, 4, 7].every((rank) => sequenceRanksBySuit.get(suit)?.has(rank))))
    add('Ittsuu', concealed ? 2 : 1);

  const allGroupAndPairTerminals =
    groups.every((group) => {
      const tile = getTypeTile(group.copyType);
      if (!tile) return false;
      if (group.kind === 'sequence') return [1, 7].includes(tileRank(tile));
      return isTerminalOrHonor(tile);
    }) && isTerminalOrHonor(pairTile);
  const hasSequence = sequenceGroups.length > 0;
  const hasHonor = tiles.some((tile) => tile.group === 'Honors');
  if (allGroupAndPairTerminals && hasSequence && hasHonor) add('Chanta', concealed ? 2 : 1);
  if (allGroupAndPairTerminals && hasSequence && !hasHonor) add('Junchan', concealed ? 3 : 2);
  if (tiles.every(isTerminalOrHonor)) add('Honroutou', 2);
  if (sequenceGroups.length === 0 && special !== 'chiitoi') add('Toitoi', 2);
  if (concealedTriplets >= 3 && special === null) add('Sanankou', 2);
  if (groups.filter((group) => group.kind === 'kan').length >= 3) add('Sankantsu', 2);

  const dragonSets = groups.filter(
    (group) => dragonIds.includes(group.copyType) && group.kind !== 'sequence',
  ).length;
  if (dragonSets === 2 && dragonIds.includes(pair)) add('Shousangen', 2);

  const suits = new Set(tiles.filter((tile) => tile.group !== 'Honors').map(suitCode));
  if (suits.size === 1 && hasHonor) add('Honitsu', concealed ? 3 : 2);
  if (suits.size === 1 && !hasHonor) add('Chinitsu', concealed ? 6 : 5);

  const tripletRanksBySuit = new Map<number, Set<string>>();
  for (const group of tripletGroups) {
    const tile = getTypeTile(group.copyType)!;
    if (tile.group === 'Honors') continue;
    const rank = tileRank(tile);
    const suits = tripletRanksBySuit.get(rank) ?? new Set<string>();
    suits.add(suitCode(tile));
    tripletRanksBySuit.set(rank, suits);
  }
  if ([...tripletRanksBySuit.values()].some((suits) => ['m', 'p', 's'].every((suit) => suits.has(suit))))
    add('Sanshoku Doukou', 2);

  // Yakuman override ordinary yaku and dora.
  const yakuman = firstTurnYakuman(context);
  if (dragonSets === 3) yakuman.push({ name: 'Daisangen', han: 13, yakuman: true });
  const windSets = groups
    .filter((group) => windIds.includes(group.copyType as Wind) && group.kind !== 'sequence')
    .map((group) => group.copyType);
  if (windSets.length === 4) yakuman.push({ name: 'Daisuushii', han: 13, yakuman: true });
  else if (windSets.length === 3 && windIds.includes(pair as Wind))
    yakuman.push({ name: 'Shousuushii', han: 13, yakuman: true });
  if (tiles.every((tile) => tile.group === 'Honors'))
    yakuman.push({ name: 'Tsuuiisou', han: 13, yakuman: true });
  if (tiles.every((tile) => tile.group !== 'Honors' && [1, 9].includes(tileRank(tile))))
    yakuman.push({ name: 'Chinroutou', han: 13, yakuman: true });
  if (
    tiles.every(
      (tile) => tile.id === 'green' || (tile.group === 'Souzu' && [2, 3, 4, 6, 8].includes(tileRank(tile))),
    )
  )
    yakuman.push({ name: 'Ryuuiisou', han: 13, yakuman: true });
  if (concealedTriplets === 4 && (context.method === 'tsumo' || wait === 'pair'))
    yakuman.push({ name: 'Suuankou', han: 13, yakuman: true });
  if (groups.filter((group) => group.kind === 'kan').length === 4)
    yakuman.push({ name: 'Suukantsu', han: 13, yakuman: true });
  if (isNineGates(tiles, state.melds.length === 0))
    yakuman.push({ name: 'Chuuren Poutou', han: 13, yakuman: true });
  if (yakuman.length) return yakuman;

  const doraHan = doraCount(state, activeIndicators(context));
  if (doraHan) add('Dora', doraHan);
  return yaku;
}

function fuFor(
  { pair, wait, groups }: WinningInterpretationFacts,
  state: HandState,
  context: ScoreContext,
  special: 'chiitoi' | null,
): { total: number; items: FuItem[] } {
  if (special === 'chiitoi') return { total: 25, items: [{ name: 'Seven Pairs fixed value', fu: 25 }] };
  const items: FuItem[] = [{ name: 'Base', fu: 20 }];
  const concealed = isClosedHand(state);
  if (context.method === 'ron' && concealed) items.push({ name: 'Concealed ron', fu: 10 });
  if (
    context.method === 'tsumo' &&
    !(
      concealed &&
      groups.filter((group) => group.kind === 'sequence').length === 4 &&
      valuePairFu(pair, context) === 0 &&
      wait === 'ryanmen'
    )
  )
    items.push({ name: 'Tsumo', fu: 2 });

  const pairFu = valuePairFu(pair, context);
  if (pairFu) items.push({ name: 'Value pair', fu: pairFu });
  if (wait === 'pair' || wait === 'kanchan' || wait === 'penchan')
    items.push({ name: `${wait} wait`, fu: 2 });

  for (const group of groups) {
    if (group.kind === 'sequence') continue;
    const tile = getTypeTile(group.copyType)!;
    const terminalOrHonor = isTerminalOrHonor(tile);
    const baseSetFu = group.kind === 'kan' ? 8 : 2;
    const terminalOrHonorMultiplier = terminalOrHonor ? 2 : 1;
    const concealedMultiplier = group.open ? 1 : 2;
    items.push({
      name: `${group.open ? 'Open' : 'Concealed'} ${group.kind === 'kan' ? 'kan' : 'triplet'}${terminalOrHonor ? ' (terminal/honor)' : ''}`,
      fu: baseSetFu * terminalOrHonorMultiplier * concealedMultiplier,
    });
  }
  const subtotal = items.reduce((sum, item) => sum + item.fu, 0);
  if (subtotal === 20 && !concealed && context.method === 'ron') {
    items.push({ name: 'Open pinfu minimum', fu: 10 });
  }
  const unroundedFu = items.reduce((sum, item) => sum + item.fu, 0);
  const roundedFu = roundFu(unroundedFu);
  if (roundedFu > unroundedFu) {
    items.push({ name: 'Round up', fu: roundedFu - unroundedFu });
  }
  return { total: roundedFu, items };
}

function handValue(
  han: number,
  fu: number,
  yakumanCount: number,
  kiriageMangan: boolean,
): { base: number; limit: string | null; cap?: ScoreResult['cap'] } {
  if (yakumanCount > 0) return { base: 8000, limit: 'Yakuman', cap: yakumanCount > 1 ? 'yakuman' : undefined };
  if (han >= 13) return { base: 6000, limit: 'Sanbaiman', cap: 'sanbaiman' };
  if (han >= 11) return { base: 6000, limit: 'Sanbaiman' };
  if (han >= 8) return { base: 4000, limit: 'Baiman' };
  if (han >= 6) return { base: 3000, limit: 'Haneman' };
  const raw = fu * 2 ** (han + 2);
  if (han >= 5 || raw >= (kiriageMangan ? 1900 : 2000)) return { base: 2000, limit: 'Mangan' };
  return { base: raw, limit: null };
}

function payments(base: number, method: WinMethod, dealer: boolean): Payments {
  const ceil100 = (value: number) => Math.ceil(value / 100) * 100;
  if (method === 'ron') {
    const ron = ceil100(base * (dealer ? 6 : 4));
    return { ron, total: ron };
  }
  if (dealer) {
    const each = ceil100(base * 2);
    return { dealer: each, total: each * 3 };
  }
  const dealerPayment = ceil100(base * 2);
  const nonDealerPayment = ceil100(base);
  return { dealer: dealerPayment, nonDealer: nonDealerPayment, total: dealerPayment + nonDealerPayment * 2 };
}

interface PaymentInput {
  han: number;
  fu: number;
  dealer: boolean;
  method: WinMethod;
  yakumanCount?: number;
  kiriageMangan?: boolean;
}

export function calculatePayments({
  han,
  fu,
  dealer,
  method,
  yakumanCount = 0,
  kiriageMangan = true,
}: PaymentInput) {
  const { base, limit, cap } = handValue(han, fu, yakumanCount, kiriageMangan);
  return { limit, cap, payments: payments(base, method, dealer) };
}

export function validateAndScore(state: HandState, context: ScoreContext, t: Translate = formatMessage): ScoreResult {
  const expected = expectedConcealedTileCount(state.melds.length);
  const allTiles = handTileIds(state);
  const allTileCounts = countTileIdentities(allTiles);
  const tileCountComplete = state.concealed.length === expected;
  const meldErrors = state.melds.flatMap((meld, index) =>
    validateMeld(meld, t).map((error) => t('Meld {index}: {error}', { index: index + 1, error })),
  );
  const copyErrors = new Set<string>();
  for (const tileId of allTiles) {
    const tile = getTile(tileId);
    if (!tile) copyErrors.add(t('The hand contains an unknown tile.'));
    else if (allTileCounts.get(tile.copyType)! > MAX_TILE_COPIES)
      copyErrors.add(t('More than four copies of {tile} are present across the hand and melds.', { tile: t(tile.label) }));
  }
  for (const redFive of allTiles
    .map((id) => getTile(id))
    .filter((tile): tile is TileDefinition => Boolean(tile && tile.red))) {
    if (allTiles.filter((id) => id === redFive.id).length > 1)
      copyErrors.add(t('Only one red {tile} may be used.', { tile: t(redFive.label.replace('Red ', '')) }));
  }
  const structureErrors = [...meldErrors, ...copyErrors];
  if (state.melds.length > 4) structureErrors.push(t('A hand can contain at most four declared meld groups.'));
  if (!tileCountComplete)
    structureErrors.push(
      t('A completed hand with {melds} meld(s) needs {expected} concealed tiles; this hand has {count}.',
        { melds: state.melds.length, expected, count: state.concealed.length }),
    );
  if (structureErrors.length) return emptyResult(context, structureErrors, tileCountComplete);

  const counts = countTileIdentities(state.concealed.map((tile) => tile.tileId));
  const meldSetCount = state.melds.length;
  const decompositions = enumerateDecompositions(counts, 4 - meldSetCount);
  const sevenPairs = isSevenPairs(counts, meldSetCount);
  const thirteenOrphans = isKokushi(allTileCounts, meldSetCount);
  const structurallyComplete = decompositions.length > 0 || sevenPairs || thirteenOrphans;
  if (!structurallyComplete)
    return emptyResult(
      context,
      [
        t('The tile count is complete, but the tiles do not form four sets and a pair, seven pairs, or thirteen orphans.'),
      ],
      true,
    );

  const contextErrors: string[] = [];
  const winningTile = getTile(context.winningTileId);
  if (
    !winningTile ||
    !state.concealed.some((tile) => getTile(tile.tileId)?.copyType === winningTile.copyType)
  )
    contextErrors.push(t('Choose a winning tile that is present in the concealed hand.'));
  if (context.riichi !== 'none' && !isClosedHand(state)) contextErrors.push(t('Riichi requires a closed hand.'));
  if (context.ippatsu && context.riichi === 'none')
    contextErrors.push(t('Ippatsu requires riichi or double riichi.'));
  if (context.tenhou && (context.seatWind !== 'east' || context.method !== 'tsumo' || state.melds.length > 0))
    contextErrors.push(
      t('Tenhou requires the dealer to win by tsumo on a closed first-turn hand without a declared kan.'),
    );
  if (
    context.chiihou &&
    (context.seatWind === 'east' || context.method !== 'tsumo' || state.melds.length > 0)
  )
    contextErrors.push(
      t('Chiihou requires a non-dealer to win by tsumo on a closed first-turn hand without a declared kan.'),
    );
  if (context.tenhou && context.chiihou) contextErrors.push(t('Tenhou and Chiihou cannot both apply.'));
  const firstTurnYaku = [context.tenhou && 'Tenhou', context.chiihou && 'Chiihou'];
  for (const yaku of firstTurnYaku) {
    if (!yaku) continue;
    if (context.rinshan) contextErrors.push(t('{yaku} cannot be combined with {other}.', { yaku: t(yaku), other: t('Rinshan Kaihou') }));
    if (context.haitei) contextErrors.push(t('{yaku} cannot be combined with {other}.', { yaku: t(yaku), other: t('Haitei') }));
    if (context.houtei) contextErrors.push(t('{yaku} cannot be combined with {other}.', { yaku: t(yaku), other: t('Houtei') }));
    if (context.riichi !== 'none') {
      const declaration = context.riichi === 'double-riichi' ? 'Double Riichi' : 'Riichi';
      contextErrors.push(t('{yaku} cannot be combined with {other}.', { yaku: t(yaku), other: t(declaration) }));
    }
  }
  if (context.rinshan && context.method !== 'tsumo')
    contextErrors.push(t('Rinshan Kaihou requires a tsumo win.'));
  if (context.rinshan && !state.melds.some((meld) => meldSize(meld.type) === 4))
    contextErrors.push(t('Rinshan Kaihou requires a declared kan (Ankan or Daiminkan).'));
  if (context.rinshan && context.ippatsu)
    contextErrors.push(t('Rinshan Kaihou cannot be combined with Ippatsu because declaring a kan ends Ippatsu.'));
  if (context.chankan && context.method !== 'ron') contextErrors.push(t('Chankan requires a ron win.'));
  if (context.chankan && winningTile && (allTileCounts.get(winningTile.copyType) ?? 0) > 1)
    contextErrors.push(
      t('Chankan requires the winning tile to be the only copy across the concealed hand and declared melds. Red and regular fives count together.'),
    );
  if (context.haitei && context.method !== 'tsumo') contextErrors.push(t('Haitei requires a tsumo win.'));
  if (context.houtei && context.method !== 'ron') contextErrors.push(t('Houtei requires a ron win.'));
  if (context.haitei && context.rinshan) contextErrors.push(t('Haitei cannot be combined with Rinshan Kaihou.'));
  if (context.houtei && context.chankan) contextErrors.push(t('Houtei cannot be combined with Chankan.'));
  const indicators = [...context.doraIndicators, ...context.uraIndicators];
  if (context.doraIndicators.length > MAX_INDICATORS_PER_ROW || context.uraIndicators.length > MAX_INDICATORS_PER_ROW)
    contextErrors.push(t('A hand can have at most five dora indicators in each indicator row.'));
  if (indicators.some((tileId) => !getTile(tileId)))
    contextErrors.push(t('Dora indicators must be selected from the tile set.'));
  const countsWithIndicators = countTileIdentities([...allTiles, ...activeIndicators(context)]);
  for (const [tileId, count] of countsWithIndicators) {
    if (count > MAX_TILE_COPIES) {
      contextErrors.push(t('More than four copies of {tile} are present across the hand, melds, and indicators.', {
        tile: t(getTile(tileId)!.label),
      }));
    }
  }
  if (contextErrors.length)
    return { ...emptyResult(context, contextErrors, true), structurallyComplete: true };

  const dealer = context.seatWind === 'east';
  const variants: {
    yaku: YakuResult[];
    fu: number;
    fuBreakdown: FuItem[];
    shape: string;
    han: number;
    yakumanCount: number;
    limit: string | null;
    cap?: ScoreResult['cap'];
    payments: Payments;
  }[] = [];

  const addVariant = (shape: string, yaku: YakuResult[], fuInfo: ReturnType<typeof fuFor>) => {
    const yakumanCount = yaku.filter((item) => item.yakuman).length;
    const han = yakumanCount > 0 ? 13 : yaku.reduce((sum, item) => sum + item.han, 0);
    const fu = yakumanCount > 0 ? 0 : fuInfo.total;
    const payment = calculatePayments({ han, fu, yakumanCount, method: context.method, dealer });
    variants.push({
      shape,
      yaku,
      han,
      fu,
      fuBreakdown: yakumanCount > 0 ? [] : fuInfo.items,
      yakumanCount,
      ...payment,
    });
  };

  if (thirteenOrphans) {
    const yakuman = [{ name: 'Thirteen Orphans', han: 13, yakuman: true }, ...firstTurnYakuman(context)];
    addVariant('Thirteen Orphans', yakuman, { total: 0, items: [] });
  }
  if (sevenPairs) {
    const interpretation: WinningInterpretationFacts = { pair: [...counts.keys()][0]!, wait: 'pair', groups: [] };
    const yaku = identifyYaku(interpretation, state, context, 'chiitoi');
    const fuInfo = fuFor(interpretation, state, context, 'chiitoi');
    addVariant('Seven Pairs', yaku, fuInfo);
  }
  const declaredGroups = meldGroups(state);
  for (const decomp of decompositions) {
    const winType = winningTile!.copyType;
    const placementOptions: (number | undefined)[] = [undefined, ...decomp.sets.map((_, index) => index)];
    for (const placement of placementOptions) {
      const wait = waitFor(decomp, winType, placement);
      if (!wait) continue;
      // A triplet completed by Ron counts as open for both yaku and fu.
      const ronTripletIndex = context.method === 'ron' && wait === 'shanpon' ? placement : undefined;
      const handGroups = decomp.sets.map((set, index) =>
        index === ronTripletIndex && set.kind === 'triplet' ? { ...set, open: true } : set,
      );
      const interpretation: WinningInterpretationFacts = {
        pair: decomp.pair,
        wait,
        groups: [...handGroups, ...declaredGroups],
      };
      const yaku = identifyYaku(interpretation, state, context, null);
      const fuInfo = fuFor(interpretation, state, context, null);
      addVariant('Four sets and a pair', yaku, fuInfo);
    }
  }
  const legal = variants.filter(
    (variant) =>
      variant.yaku.some((item) => item.yakuman) || variant.yaku.some((item) => item.name !== 'Dora'),
  );
  if (!legal.length) {
    return {
      ...emptyResult(
        context,
        [t('This hand is structurally complete, but has no yaku. Dora alone does not make a legal win.')],
        true,
      ),
      structurallyComplete: true,
    };
  }
  legal.sort((a, b) =>
    b.payments.total - a.payments.total || b.yakumanCount - a.yakumanCount || b.han - a.han || b.fu - a.fu,
  );
  const best = legal[0]!;
  return {
    tileCountComplete: true,
    structurallyComplete: true,
    legalWin: true,
    messages: [t('Legal winning hand.')],
    yaku: best.yaku,
    han: best.han,
    fu: best.yakumanCount > 0 ? null : best.fu,
    fuBreakdown: best.fuBreakdown,
    limit: best.limit,
    cap: best.cap,
    payments: best.payments,
    method: context.method,
    dealer,
    selectedShape: best.shape,
  };
}

function isNineGates(tiles: TileDefinition[], concealed: boolean) {
  if (
    !concealed ||
    tiles.length !== 14 ||
    tiles.some((tile) => tile.group === 'Honors') ||
    new Set(tiles.map(suitCode)).size !== 1
  )
    return false;
  const counts = Array.from({ length: 9 }, () => 0);
  for (const tile of tiles) counts[tileRank(tile) - 1]!++;
  const minimum = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  return counts.every((count, index) => count >= minimum[index]!);
}

function emptyResult(context: ScoreContext, messages: string[], tileCountComplete: boolean): ScoreResult {
  return {
    tileCountComplete,
    structurallyComplete: false,
    legalWin: false,
    messages,
    yaku: [],
    han: 0,
    fu: null,
    fuBreakdown: [],
    limit: null,
    payments: null,
    method: context.method,
    dealer: context.seatWind === 'east',
  };
}
