# RiichiMan

Terms for the Japanese mahjong hand-building and scoring domain.

## Tiles

**Tile face**:
The visible identity of a Japanese mahjong tile, represented by one of 34 standard faces or one of the three red-five variants.
_Avoid_: tile image, tile asset

**Tile identity**:
A tile's suit and rank or its specific honour. A regular five and a **Red five** of the same suit share a tile identity and have distinct **Tile faces**.

**Tile back**:
The concealed-facing side of a mahjong tile, used to represent a tile whose **Tile face** is not displayed.
_Avoid_: hidden tile, blank tile

**Red five**:
A special five tile variant for manzu, pinzu, or souzu that shares the normal five's tile identity while remaining visually distinct.
_Avoid_: red tile, aka tile

## Melds

**Ankan**:
A concealed **Kan**.
_Avoid_: concealed pon, closed daiminkan

**Concealed hand**:
The individually held tiles outside declared **Melds**; its tile order is user-controlled and it supplies the winning tile in this application.
_Avoid_: closed hand, loose tiles

**Kan**:
A declared **Meld** of four copies of the same **Tile identity**.

**Meld**:
A declared tile group that forms part of a winning hand, such as a chi, pon, daiminkan, or **Ankan**.
_Avoid_: tile group, set

## Scoring

**Kiriage Mangan**:
The rule that awards Mangan payments to 4 han 30 fu and 3 han 60 fu hands.

**Yakuman**:
A yaku that earns the highest scoring tier, such as Daisangen or Tsuuiisou. Several yakuman can apply to one valid interpretation of a winning hand.

**Yakuman limit**:
The highest payment tier in RiichiMan's preset. One or more **Yakuman** earn the same total payment for a given win method and dealer status.

**Sanbaiman**:
The highest payment tier for a hand scored by han in RiichiMan's preset. It starts at 11 han.
