# Scoring rules used by the hand checker

The checker uses a four-player Japanese riichi scoring preset based on the [EMA Riichi Rules 2025 rulebook](https://mahjongbond.org/wp-content/uploads/2025/10/riichi_rulebook_2025_final_draft_26.09.2025.pdf), which the EMA page says takes effect on 1 January 2026. The project extends that preset to retain the red-five tiles already present in the palette.

## Hand structure and declarations

- A regular complete hand is four set groups and a pair. Seven Pairs and Thirteen Orphans are the supported special shapes and require a closed hand.
- Chi, Pon, Daiminkan, and Ankan each count as one declared group for structure. Daiminkan and Ankan each contribute four physical tiles to copy limits and dora.
- Ankan is a declared meld of four matching tile identities. It is a concealed kan for fu and closed-hand yaku; it is never inferred from four matching concealed tiles.
- The EMA preset still disallows a declared concealed kan for Tenhou, Chiihou, and Nine Gates, whose required shapes or first-turn states cannot include one.
- The concealed section includes the winning tile and must contain `14 - 3 × declared meld groups` tiles. Invalid and incomplete meld cards block scoring.
- Changing a four-tile meld to Chi or Pon keeps the extra tile visible for editing. The meld remains invalid until its tiles match the selected type.
- A maximum of four copies of each tile identity applies across the concealed hand, declared melds, and dora and ura dora indicators. Red fives share the regular five's identity. The concealed hand and melds may contain only one red five of each suit.

## Yaku and bonuses

The checker recognizes Riichi, Double Riichi, Ippatsu, Menzen Tsumo, Tenhou, Chiihou, Pinfu, Iipeikou, Ryanpeikou, Tanyao, Yakuhai, Rinshan Kaihou, Chankan, Haitei, Houtei, Chiitoitsu, Sanshoku Doujun, Ittsuu, Chanta, Junchan, Sanshoku Doukou, Sanankou, Sankantsu, Toitoi, Shousangen, Honroutou, Honitsu, Chinitsu, Kokushi Musou, Suuankou, Daisangen, Shousuushii, Daisuushii, Tsuuiisou, Chinroutou, Ryuuiisou, Suukantsu, and Chuuren Poutou.

- At least one non-dora yaku is required. Dora, ura dora, and red fives add han but cannot make a hand legal by themselves.
- Open Tanyao is enabled. Riichi and other closed-only yaku are not awarded when an open meld is present; Ankan does not open the hand. Open han reductions are applied to Sanshoku Doujun, Ittsuu, Chanta, Junchan, Honitsu, and Chinitsu.
- Chankan requires Ron and exactly one copy of the winning tile's identity across the winner's concealed hand and declared melds. The opponent holds the other three copies. Red and regular fives of the same suit count together. Chankan can combine with Ippatsu, and Thirteen Orphans can rob an Ankan to fill a missing orphan.
- Rinshan Kaihou requires Tsumo and at least one declared Ankan or Daiminkan. It is incompatible with Ippatsu, Tenhou, Chiihou, and Haitei. Houtei is incompatible with Chankan.
- Tenhou and Chiihou are incompatible with Haitei, Houtei, Riichi, and Double Riichi.
- One red five in each numbered suit is counted as one dora han. Dora indicators advance within their suit, East-South-West-North, and White-Green-Red cycles. Ura dora indicators apply with Riichi or Double Riichi. Selecting Not declared clears the ura dora indicators in the calculator.
- The checker lists every yakuman achieved together in the selected interpretation, including Tsuuiisou for Seven Pairs of all honors. If interpretations tie on payment, the checker prefers the one with the most yakuman. A hand with multiple yakuman displays “capped at yakuman” and receives the single-yakuman payment. Double-yakuman variants such as thirteen-sided Kokushi, tanki Suuankou, Junsei Chuuren, and four wind sets are not distinguished.

## Fu, limits, and payment

- Fu uses a 20-fu base; closed Ron adds 10, Tsumo adds 2 except Pinfu Tsumo, and sets, value pairs, and waits add their usual fu. Ankan uses concealed-kan fu values. Seven Pairs scored by han is fixed at 25 fu. Fu rounds up to 10.
- An open Ron with no other fu scores 30 fu. The EMA calculation adds 2 fu before rounding. The checker shows the adjustment to 30 fu in one step.
- A double-wind pair is 2 fu under the selected EMA preset. Kiriage Mangan is enabled: 4 han 30 fu and 3 han 60 fu round to Mangan.
- Limits are Mangan (5 han or limit base), Haneman (6–7), Baiman (8–10), Sanbaiman (11+), and Yakuman. A legal hand with no yakuman and at least 13 total han, including dora, ura dora, and red fives, displays “capped at sanbaiman” and receives the Sanbaiman payment.
- Payments use the standard basic-point formula, dealer/non-dealer multipliers, and round up to 100. The screen does not add honba counters or riichi sticks because their values are not inputs in this hand-builder task.
- Scoring Tables uses the same preset and enables Kiriage Mangan by default. Its toggle lets players compare payments for 4 han 30 fu and 3 han 60 fu without the upgrade. The Score Calculator always applies the preset's upgrade.

## Inputs and limits

Winning tile, win method, seat wind, round wind, Riichi state, situational yaku, and dora indicators are user supplied. Confirm Hand reports incompatible selections and leaves them visible for editing. The scorer checks Tenhou and Chiihou against the winner's seat, Tsumo, declared melds, and incompatible selections. First-turn timing and interruptions are supplied by the player's selection. The editor has no discard river, so furiten cannot be checked. Liability payments (pao), multiple ron, nagashi mangan, and game-level counters are outside this hand-level score result. Only the yaku listed above are evaluated.
