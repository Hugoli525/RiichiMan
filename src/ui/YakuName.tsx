import { useLanguage } from '../i18n/language';

// Display names follow the EMA yaku list where it supplies a distinct English name.
const englishNames: Readonly<Partial<Record<string, string>>> = {
  'Menzen Tsumo': 'Fully Concealed Hand',
  'Rinshan Kaihou': 'After a Quad',
  Chankan: 'Robbing a Quad',
  Haitei: 'Under the Sea',
  Houtei: 'Under the River',
  Tanyao: 'All Simples',
  Iipeikou: 'Pure Double Sequence',
  Ryanpeikou: 'Twice Pure Double Sequence',
  'Sanshoku Doujun': 'Mixed Triple Sequence',
  Ittsuu: 'Pure Straight',
  Chanta: 'Half Outside Hand',
  Junchan: 'Full Outside Hand',
  Honroutou: 'All Terminals and Honours',
  Toitoi: 'All Triplets',
  Sanankou: 'Three Concealed Triplets',
  Sankantsu: 'Three Quads',
  Shousangen: 'Little Three Dragons',
  Honitsu: 'Half Flush',
  Chinitsu: 'Full Flush',
  'Sanshoku Doukou': 'Triple Triplet',
  Tenhou: 'Blessing of Heaven',
  Chiihou: 'Blessing of Earth',
  Daisangen: 'Big Three Dragons',
  Daisuushii: 'Big Four Winds',
  Shousuushii: 'Little Four Winds',
  Tsuuiisou: 'All Honours',
  Chinroutou: 'All Terminals',
  Ryuuiisou: 'All Green',
  Suuankou: 'Four Concealed Triplets',
  Suukantsu: 'Four Quads',
  'Chuuren Poutou': 'Nine Gates',
};

const romajiNames: Readonly<Partial<Record<string, string>>> = {
  'Double Riichi': 'Daburu Riichi',
  'Seven Pairs': 'Chiitoitsu',
  'Thirteen Orphans': 'Kokushi Musou',
  'White Dragon': 'Haku',
  'Green Dragon': 'Hatsu',
  'Red Dragon': 'Chun',
  'Seat Wind': 'Jikaze',
  'Round Wind': 'Bakaze',
};

export default function YakuName({ name }: { name: string }) {
  const { language, t } = useLanguage();
  if (language === 'zh-Hant') return <span className="yaku-name">{t(name)}</span>;

  const english = englishNames[name];
  const romaji = english ? name : romajiNames[name];

  return (
    <span className="yaku-name">
      <span>{english ?? name}</span>
      {romaji && <> <span className="yaku-romaji" lang="ja-Latn">{romaji}</span></>}
    </span>
  );
}
