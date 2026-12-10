import { getTile, type TileDefinition } from '../../mahjong/tiles';

type LocalizedText = { en: string; 'zh-Hant': string };

type ExampleTileGroup = { kind: 'tiles' | 'kan'; tiles: TileDefinition[] };
type ExampleHand = { groups: ExampleTileGroup[]; winningTile?: TileDefinition };

export interface YakuReferenceEntry {
  name: string;
  description: LocalizedText;
  openHand?: 'closed-only' | number;
  example: { hand: ExampleHand; note?: LocalizedText } | { hand?: never; note: LocalizedText };
}

type YakuSection = {
  value: 1 | 2 | 3 | 6 | 'Yakuman';
  entries: readonly YakuReferenceEntry[];
};

const honours = ['east', 'south', 'west', 'north', 'white', 'green', 'red'];

// Standard m/p/s/z notation. Spaces show the intended groups in the illustrated hand.
function readGroups(notation: string, kind: ExampleTileGroup['kind']): ExampleTileGroup[] {
  return notation.split(' ').map((group) => {
    const suit = group.slice(-1);
    const tiles = Array.from(group.slice(0, -1), (rank) =>
      getTile(suit === 'z' ? honours[Number(rank) - 1]! : `${suit}${rank}`)!,
    );
    return { kind, tiles };
  });
}

function exampleHand(notation: string, { kans, winningTile }: { kans?: string; winningTile?: string } = {}): ExampleHand {
  return {
    groups: [...(kans ? readGroups(kans, 'kan') : []), ...readGroups(notation, 'tiles')],
    winningTile: winningTile ? getTile(winningTile)! : undefined,
  };
}

export const yakuSections: readonly YakuSection[] = [
  {
    value: 1,
    entries: [
      {
        name: 'Riichi', openHand: 'closed-only',
        description: { en: 'Win after declaring riichi with a closed hand in tenpai and staking 1,000 points.', 'zh-Hant': '門前聽牌時宣告立直，支付 1,000 點後和牌。' },
        example: { note: { en: 'You declare riichi when you reach tenpai and call ron on your winning tile three turns later.', 'zh-Hant': '你聽牌時宣告立直，三巡後榮和他家打出的和牌張。' } },
      },
      {
        name: 'Ippatsu', openHand: 'closed-only',
        description: { en: 'After declaring riichi, win by ron before your next draw or by self-draw on that draw. A call for a meld or a completed kan interrupts Ippatsu.', 'zh-Hant': '立直後，在下一次摸牌前榮和，或在該次摸牌時自摸。期間的鳴牌或成立的槓會中斷一發。' },
        example: { note: { en: 'You declare riichi, nobody calls or declares a kan, and you win on your next draw.', 'zh-Hant': '你宣告立直，期間無人鳴牌或宣告槓，然後在下一次摸牌時自摸。' } },
      },
      {
        name: 'Menzen Tsumo', openHand: 'closed-only',
        description: { en: 'Win by drawing the winning tile yourself with a closed hand.', 'zh-Hant': '保持門前清，自己摸進和牌張。' },
        example: { note: { en: 'You keep your hand closed and draw the 6 Pin you need to win.', 'zh-Hant': '你保持門前清，並摸進所等的六筒自摸。' } },
      },
      {
        name: 'Pinfu', openHand: 'closed-only',
        description: { en: 'Four sequences, a pair that earns no fu, and a two-sided wait for the winning sequence.', 'zh-Hant': '由四組順子與一組不計符的雀頭組成，且和牌張必須完成兩面聽的順子。' },
        example: { hand: exampleHand('234m 456m 345p 678s 22p', { winningTile: 's8' }), note: { en: '6 and 7 Sou wait on 5 or 8 Sou. Here, {tile} wins.', 'zh-Hant': '六索和七索兩面聽五索或八索。此例以{tile}和牌。' } },
      },
      {
        name: 'Iipeikou', openHand: 'closed-only',
        description: { en: 'Two sequences have the same ranks and suit.', 'zh-Hant': '有兩組數字與花色均相同的順子。' },
        example: { hand: exampleHand('234p 234p 456s 789m 55m') },
      },
      {
        name: 'Tanyao',
        description: { en: 'Every tile is a numbered tile from 2 through 8.', 'zh-Hant': '整副手牌只使用二至八的數牌。' },
        example: { hand: exampleHand('234m 345p 567s 678s 22p') },
      },
      {
        name: 'White Dragon',
        description: { en: 'A triplet or kan of white dragons earns 1 han.', 'zh-Hant': '白板刻子或槓子計 1 番。' },
        example: { hand: exampleHand('555z 123m 456p 678s 55p') },
      },
      {
        name: 'Green Dragon',
        description: { en: 'A triplet or kan of green dragons earns 1 han.', 'zh-Hant': '發財刻子或槓子計 1 番。' },
        example: { hand: exampleHand('666z 123m 456p 678s 55p') },
      },
      {
        name: 'Red Dragon',
        description: { en: 'A triplet or kan of red dragons earns 1 han.', 'zh-Hant': '紅中刻子或槓子計 1 番。' },
        example: { hand: exampleHand('777z 123m 456p 678s 55p') },
      },
      {
        name: 'Seat Wind',
        description: { en: 'A triplet or kan matching your seat wind earns 1 han. If it also matches the round wind, the two yaku add up to 2 han.', 'zh-Hant': '自風的刻子或槓子計 1 番。若自風也是場風，兩個役種合計 2 番。' },
        example: { hand: exampleHand('222z 123m 456p 678s 55p'), note: { en: 'Your seat wind is South.', 'zh-Hant': '你的座位是南家。' } },
      },
      {
        name: 'Round Wind',
        description: { en: 'A triplet or kan matching the round wind earns 1 han. If it also matches your seat wind, the two yaku add up to 2 han.', 'zh-Hant': '場風的刻子或槓子計 1 番。若場風也是自風，兩個役種合計 2 番。' },
        example: { hand: exampleHand('111z 123m 456p 678s 55p'), note: { en: 'The round wind is East.', 'zh-Hant': '場風為東。' } },
      },
      {
        name: 'Rinshan Kaihou',
        description: { en: 'Win by drawing the replacement tile after declaring a kan.', 'zh-Hant': '宣告槓後，摸進嶺上補牌並自摸。' },
        example: { note: { en: 'After declaring a kan of 1 Man, you draw your winning tile as a replacement from the dead wall.', 'zh-Hant': '你宣告槓一萬後，從王牌摸取補牌，正好摸進和牌張。' } },
      },
      {
        name: 'Chankan',
        description: { en: 'Declare ron on the tile an opponent adds to an open triplet to make a kan. The kan is interrupted, so Chankan can combine with Ippatsu. Thirteen Orphans can also rob a concealed kan.', 'zh-Hant': '對手將一張牌加到明刻上形成加槓時，榮和該張牌。該槓未成立，因此搶槓可以和一發同時成立。國士無雙也可搶暗槓。' },
        example: { note: { en: 'When an opponent adds 6 Pin to their open triplet of 6 Pin, you call ron on the added tile.', 'zh-Hant': '對手將一張六筒加到其六筒明刻上時，你榮和該張六筒。' } },
      },
      {
        name: 'Haitei',
        description: { en: 'Win by self-draw on the final tile of the live wall.', 'zh-Hant': '摸進牌山的最後一張牌並自摸。' },
        example: { note: { en: 'You draw the one remaining tile in the live wall and complete your hand.', 'zh-Hant': '你摸進牌山最後一張可摸的牌並自摸。' } },
      },
      {
        name: 'Houtei',
        description: { en: 'Win by ron on the final discard after the live wall is exhausted.', 'zh-Hant': '牌山摸完後，榮和該局最後一張捨牌。' },
        example: { note: { en: 'You call ron when the player who took the final draw discards your winning tile.', 'zh-Hant': '摸完牌山最後一張牌的玩家打出你的和牌張，你榮和。' } },
      },
    ],
  },
  {
    value: 2,
    entries: [
      {
        name: 'Double Riichi', openHand: 'closed-only',
        description: { en: 'Declare riichi on your first discard, before any tile call or kan declaration, and go on to win.', 'zh-Hant': '在任何鳴牌或槓宣告之前，於自己的第一張捨牌宣告立直，之後和牌。' },
        example: { note: { en: 'You reach tenpai on your first draw, declare riichi on your first discard before anyone calls or declares a kan, and win later.', 'zh-Hant': '你第一摸便聽牌，在無人鳴牌或宣告槓的情況下以第一張捨牌宣告立直，之後和牌。' } },
      },
      {
        name: 'Seven Pairs', openHand: 'closed-only',
        description: { en: 'Seven pairs of different tile identities.', 'zh-Hant': '由七組各不相同的對子組成。' },
        example: { hand: exampleHand('11m 33m 99m 22p 88p 44s 77z') },
      },
      {
        name: 'Sanshoku Doujun', openHand: 1,
        description: { en: 'The same sequence appears once in each of the three numbered suits.', 'zh-Hant': '萬子、筒子與索子各有一組數字相同的順子。' },
        example: { hand: exampleHand('234m 234p 234s 678s 66p') },
      },
      {
        name: 'Ittsuu', openHand: 1,
        description: { en: 'The sequences 1-2-3, 4-5-6, and 7-8-9 all belong to the same suit.', 'zh-Hant': '同一種花色中，集齊一二三、四五六、七八九三組順子。' },
        example: { hand: exampleHand('123m 456m 789m 234p 55s') },
      },
      {
        name: 'Chanta', openHand: 1,
        description: { en: 'Every set and the pair contain a terminal or honour. The hand includes at least one sequence and one honour tile.', 'zh-Hant': '每組面子和雀頭都含有么九牌，且至少有一組順子和一張字牌。' },
        example: { hand: exampleHand('123m 789p 111s 111z 77z') },
      },
      {
        name: 'Sanshoku Doukou',
        description: { en: 'Three triplets or kans of the same rank, one in each numbered suit.', 'zh-Hant': '萬子、筒子與索子各有一組數字相同的刻子或槓子。' },
        example: { hand: exampleHand('333m 333p 333s 678m 22p') },
      },
      {
        name: 'Sanankou',
        description: { en: 'Three concealed triplets or kans. A triplet completed by ron is treated as open for this yaku.', 'zh-Hant': '有三組暗刻或暗槓。由榮和補成的刻子在計算此役時視為明刻。' },
        example: { hand: exampleHand('222p 555p 777s 234m 11z', { winningTile: 'm4' }), note: { en: 'Win on {tile} to finish the sequence. All three triplets are concealed.', 'zh-Hant': '以{tile}和牌，完成順子，三組刻子皆為暗刻。' } },
      },
      {
        name: 'Sankantsu',
        description: { en: 'The hand contains three declared kans.', 'zh-Hant': '手牌中有三組已宣告的槓。' },
        example: { hand: exampleHand('456m 66p', { kans: '1111m 3333p 7777s' }) },
      },
      {
        name: 'Toitoi',
        description: { en: 'Four triplets or kans and a pair.', 'zh-Hant': '由四組刻子或槓子與一組雀頭組成。' },
        example: { hand: exampleHand('222m 555m 333p 777s 11z', { winningTile: 's7' }), note: { en: 'Ron on {tile} to complete the fourth triplet.', 'zh-Hant': '榮和{tile}，完成第四組刻子。' } },
      },
      {
        name: 'Shousangen',
        description: { en: 'Two dragon triplets or kans and a pair of the third dragon. Each dragon set also earns its own 1-han yaku.', 'zh-Hant': '三種三元牌中，兩種組成刻子或槓子，另一種作為雀頭。兩組三元牌面子各另計 1 番。' },
        example: { hand: exampleHand('555z 666z 234m 789p 77z') },
      },
      {
        name: 'Honroutou',
        description: { en: 'The hand uses only terminals and honours, with at least one of each. It takes the form of All Triplets or Seven Pairs.', 'zh-Hant': '整副手牌只由老頭牌和字牌組成，兩者皆須出現，牌型為對對和或七對子。' },
        example: { hand: exampleHand('11m 99m 11p 99s 11z 33z 55z') },
      },
    ],
  },
  {
    value: 3,
    entries: [
      {
        name: 'Ryanpeikou', openHand: 'closed-only',
        description: { en: 'Four sequences arranged into two pairs of identical sequences, plus a pair of tiles.', 'zh-Hant': '四組順子兩兩相同，形成兩組一盃口，另有一組雀頭。' },
        example: { hand: exampleHand('234m 234m 456p 456p 66s') },
      },
      {
        name: 'Junchan', openHand: 2,
        description: { en: 'Every set and the pair contain a terminal, and the hand includes at least one sequence. All tiles are numbered tiles.', 'zh-Hant': '每組面子和雀頭都含有老頭牌，至少有一組順子，整副手牌只使用數牌。' },
        example: { hand: exampleHand('123m 789m 123p 999s 11s') },
      },
      {
        name: 'Honitsu', openHand: 2,
        description: { en: 'Uses tiles from exactly one numbered suit together with honours.', 'zh-Hant': '由同一種花色的數牌與字牌組成，兩者皆須出現。' },
        example: { hand: exampleHand('123s 456s 789s 555z 11z') },
      },
    ],
  },
  {
    value: 6,
    entries: [
      {
        name: 'Chinitsu', openHand: 5,
        description: { en: 'Every tile is from the same numbered suit.', 'zh-Hant': '整副手牌只由同一種數牌花色組成。' },
        example: { hand: exampleHand('123p 234p 456p 789p 55p') },
      },
    ],
  },
  {
    value: 'Yakuman',
    entries: [
      {
        name: 'Tenhou', openHand: 'closed-only',
        description: { en: 'As East, win with your starting hand before declaring any kan.', 'zh-Hant': '東家在起手時已和牌，且尚未宣告任何槓。' },
        example: { note: { en: 'You are East and the 14 tiles you receive at the deal already form a winning hand.', 'zh-Hant': '你是東家，配牌得到的十四張牌已構成和牌牌型。' } },
      },
      {
        name: 'Chiihou', openHand: 'closed-only',
        description: { en: 'As a non-dealer, win by self-draw on your first draw before any tile call or kan declaration.', 'zh-Hant': '子家在任何鳴牌或槓宣告之前，於自己的第一摸自摸。' },
        example: { note: { en: 'As South, you win on your first draw after East discards and nobody calls.', 'zh-Hant': '你是南家，東家打出第一張牌後無人鳴牌，你第一摸便自摸。' } },
      },
      {
        name: 'Thirteen Orphans', openHand: 'closed-only',
        description: { en: 'One each of the six terminals and seven honours, plus a second copy of any one of them.', 'zh-Hant': '六種老頭牌和七種字牌各一張，再加上其中任一種作為對子。' },
        example: { hand: exampleHand('19m 19p 19s 1234567z 1z') },
      },
      {
        name: 'Chuuren Poutou', openHand: 'closed-only',
        description: { en: 'In a single suit, hold three 1s, three 9s, one of each rank from 2 through 8, and one extra tile of that suit. The hand must have zero declared kans.', 'zh-Hant': '同一種花色中，有三張一、三張九、二至八各一張，再加上任一張同花色的牌。手牌不得有已宣告的槓。' },
        example: { hand: exampleHand('111m 2345678m 999m 5m') },
      },
      {
        name: 'Suuankou', openHand: 'closed-only',
        description: { en: 'Four concealed triplets or kans and a pair. For ron, the winning tile must complete the pair.', 'zh-Hant': '由四組暗刻或暗槓與一組雀頭組成。若以榮和和牌，和牌張必須補成雀頭。' },
        example: { hand: exampleHand('222m 666m 444p 888s 22z', { winningTile: 'south' }), note: { en: 'Ron on {tile} to complete the pair, or win by self-draw.', 'zh-Hant': '榮和{tile}以補成雀頭，或以自摸和牌。' } },
      },
      {
        name: 'Suukantsu',
        description: { en: 'The hand contains four declared kans and a pair.', 'zh-Hant': '由四組已宣告的槓與一組雀頭組成。' },
        example: { hand: exampleHand('22z', { kans: '1111m 3333p 7777s 5555z' }) },
      },
      {
        name: 'Daisangen',
        description: { en: 'A triplet or kan of each of the three dragons.', 'zh-Hant': '白板、發財與紅中各有一組刻子或槓子。' },
        example: { hand: exampleHand('555z 666z 777z 234m 66p') },
      },
      {
        name: 'Shousuushii',
        description: { en: 'Triplets or kans of three different winds and a pair of the fourth wind.', 'zh-Hant': '三種風牌各組成一組刻子或槓子，第四種風牌作為雀頭。' },
        example: { hand: exampleHand('111z 222z 333z 456m 44z') },
      },
      {
        name: 'Daisuushii',
        description: { en: 'A triplet or kan of each of the four winds.', 'zh-Hant': '東、南、西、北各有一組刻子或槓子。' },
        example: { hand: exampleHand('111z 222z 333z 444z 55m') },
      },
      {
        name: 'Tsuuiisou',
        description: { en: 'Every tile is a wind or dragon.', 'zh-Hant': '整副手牌只使用字牌。' },
        example: { hand: exampleHand('111z 222z 333z 666z 77z') },
      },
      {
        name: 'Chinroutou',
        description: { en: 'Every tile is a 1 or a 9 from the numbered suits.', 'zh-Hant': '整副手牌只使用一和九的數牌。' },
        example: { hand: exampleHand('111m 999m 111p 999s 11s') },
      },
      {
        name: 'Ryuuiisou',
        description: { en: 'The hand uses only 2, 3, 4, 6, and 8 Sou and the green dragon. Any subset of those tiles can be used.', 'zh-Hant': '只可使用二、三、四、六、八索以及發財，可使用其中部分牌種。' },
        example: { hand: exampleHand('234s 234s 666s 888s 66z') },
      },
    ],
  },
];
