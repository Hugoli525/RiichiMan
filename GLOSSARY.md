# RiichiMan

Terms for Japanese mahjong hand-building, scoring, practice, and RiichiMan accounts.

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

**Tile wall**:
The calculator's palette of **Tile faces** for building the **Concealed hand** and **Melds**.

## Melds

**Ankan**:
A concealed **Kan**.
_Avoid_: concealed pon, closed daiminkan

**Concealed hand**:
The individually held tiles outside declared **Melds** that supply the winning tile in the calculator. Players can arrange these tiles manually or use Auto order to follow the **Tile wall** order.
_Avoid_: closed hand, loose tiles

**Kan**:
A declared **Meld** of four copies of the same **Tile identity**.

**Meld**:
A declared tile group that forms part of a winning hand, such as a chi, pon, daiminkan, or **Ankan**.
_Avoid_: tile group, set

## Scoring

**Dora indicator**:
A tile that identifies the next **Tile identity** in its suit or honour cycle as dora.

**Ura dora indicator**:
A **Dora indicator** from the underside of the dead wall that applies to a winning hand with Riichi or Double Riichi.

**Yaku**:
A scoring pattern or win condition that a winning hand can satisfy. A hand must qualify for at least one yaku to win.

**Han**:
The unit used to count the value of regular **Yaku** and scoring bonuses such as dora.

**Chinitsu**:
A yaku for a winning hand made entirely of tiles from a single numbered suit.

**Kiriage Mangan**:
The rule that awards Mangan payments to 4 han 30 fu and 3 han 60 fu hands.

**Yakuman**:
A yaku that earns the highest scoring tier, such as Daisangen or Tsuuiisou. Several yakuman can apply to one valid interpretation of a winning hand.

**Yakuman limit**:
The highest payment tier in RiichiMan's preset. One or more **Yakuman** earn the same total payment for a given win method and dealer status.

**Sanbaiman**:
The highest payment tier for a hand scored by han in RiichiMan's preset. It starts at 11 han.

**Winning interpretation**:
One way to read a completed winning hand, defined by its winning shape and, where applicable, the group the winning tile completes.

## Practice

**Tenpai**:
The state of a hand that is one tile away from a winning shape.

**Wait**:
A **Tile identity** that completes the winning shape of a hand in **Tenpai**.

**Remaining copies**:
Copies of a **Tile identity** that are unaccounted for among the tiles a player can see, including their hand and any discards.

**Best discard**:
A discard that leaves a hand in **Tenpai** with the highest total of **Remaining copies** across its **Waits**. Multiple discards can share the highest total.

## Accounts

**Account**:
A player's registered identity on RiichiMan. The player can sign in with their password and either their **Username** or verified email address, even on an unrecognized browser.

**Username**:
The required, unique, case-insensitive sign-in name a player chooses, displayed in lowercase and made up of 4–32 English letters, digits, hyphens, or underscores (all-digit names are allowed). A player can change it while keeping the same **Account ID**, and the previous name immediately becomes available to other players.
_Avoid_: user ID, account ID

**Nickname**:
The required display name for an **Account** contains 1–32 Unicode extended grapheme clusters after trimming surrounding whitespace and can use any writing system, be shared by multiple **Accounts**, and change independently of the **Username**. If the player leaves it blank at sign-up, it defaults to the **Username** as typed, including capitalization.

**Account ID**:
The stable internal identifier RiichiMan assigns to an **Account**.

**Email verification**:
Confirmation that a player can receive messages at the email address supplied for their **Account**. During sign-up, the player enters their email address and confirms the code sent to it before reaching the screen for their **Username**, optional **Nickname**, and password.

**Account setup**:
The process of creating an **Account** and saving its profile. After **Email verification**, a **Guest** chooses a **Username**, an optional **Nickname**, and a password, while a signed-in player with a missing profile finishes setup by saving a **Nickname**.

**Password change**:
A signed-in player replaces their **Account** password by confirming their current password.

**Password reset**:
A player recovers access to their **Account** by confirming a code sent to their verified email address and choosing a new password.

**Guest**:
A visitor using RiichiMan without signing in.
