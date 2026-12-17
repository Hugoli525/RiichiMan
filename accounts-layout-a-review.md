# Accounts Layout A verification for #33

Local RiichiMan ran at 1280 × 800 and 390 × 700 beside the pinned [A · Overlay prototype](https://github.com/Hugoli525/RiichiMan/blob/aab5ca17288a236b0ba79edfa4c9c409c094be78/design/riichiman-account-prototypes.html). The browser fixture rendered the real React app and supplied deterministic Clerk and profile responses. The comparison checked visible English text in order, overlay position and dimensions, and screenshots for seven representative states at each size.

| Screen and message states | 1280 × 800 | 390 × 700 |
| --- | --- | --- |
| Guest popover, sign-in footer, missing identifier, bad credentials, success, signed-in avatar and profile | Pass | Pass |
| Expiry notice, expired-session popover and sign-in prompt | Pass | Pass |
| Sign-up email validation and duplicate address, verification, change email, resend, bad code, profile steps, both field errors, Username collision and minimum-length error | Pass | Pass |
| Incomplete setup popover, retry dialog, return to calculator with tool state, successful retry, default and explicit Nickname, uninterrupted completion | Pass | Pass |
| Recovery email and return to Sign in, invalid email, neutral confirmation and resend, change email, bad code, new password and minimum-length error, reset and signed-in result | Pass | Pass |
| Settings field order, unchanged save, simultaneous errors, collision, Nickname-only and partial-save failures, retry and green success feedback | Pass | Pass |
| Sign-out confirmation, cancel and restored focus, confirmation and Guest result | Pass | Pass |
| Traditional Chinese sign-in and sign-up smoke check, steps, password hint and error | Pass | Pass |

The [per-state results](accounts-layout-a-checks.json) contain 53 checks per viewport. The [desktop screenshots](accounts-layout-a-1280.png) and [mobile screenshots](accounts-layout-a-390.png) show the pinned reference and the local app at each size. The existing Playwright check covers short-height internal scrolling, focus and draft retention on resize, and focus restoration. The automated app suite also covers the translated guest dialog and the Clerk/D1 behavior through the existing boundaries. The visual fixture did not send live Clerk email or make production writes.

## Production details for review

| Situation | Wording and placement |
| --- | --- |
| Password minimum | **At least 15 characters.** sits under the password field as a hint and above the submit button as a validation error. Traditional Chinese uses **至少 15 個字元。** [Approved wording](https://github.com/Hugoli525/RiichiMan/issues/33#issuecomment-7818666964) |
| Other Clerk password restrictions | **Choose a stronger password and try again.** appears in the same feedback area. Clerk remains authoritative for password acceptance. |
| Profile loading, unavailable, or missing a saved draft | **Loading Account…** and **Your Account profile is unavailable.** appear below the Account popover heading. When a verified Account has no saved draft, the setup dialog asks the player to **Save your Nickname to finish your RiichiMan profile.** and offers **Finish setup**. While saving, the dialog says **Saving your account details…**. |
| Temporary service failures | Rate limits and operation-specific retry messages appear above the form submit button. For sign-out and setup, retry feedback appears before the action row. Existing Clerk CAPTCHA, when required, renders below the sign-up email field and before the submit area. |
| Other RiichiMan tools | **Return to the tool** returns to the current tool. The expiry notice says **Your session ended. You can keep using this tool.** |
| Focus and new codes | The first input receives focus on entry. Sign-out initially focuses Cancel. Resending a code clears the previous entry and keeps focus on the verification field. These preserve existing production interactions. |

### Production-only failure copy

| Action | Message above the submit button or confirmation row |
| --- | --- |
| Sign in | We couldn’t sign you in. Please try again. |
| Send the sign-up code | We couldn’t send a verification code. Please try again. |
| Verify a code in sign-up or recovery | We couldn’t verify this code. Please try again. |
| Resend the sign-up code | We couldn’t resend the verification code. Please try again. |
| Create the Account before creating its profile | We couldn’t create your account. Please try again. |
| Retry the Account profile write | We couldn’t finish setting up your Account. Please try again. |
| Request or resend the recovery code | We couldn’t request a recovery code. Please try again. |
| Finish setting the recovery password | We couldn’t finish resetting your password. Please try again. |
| Clerk rejects a password for another requirement | Choose a stronger password and try again. |
| Clerk rate limits an attempt | Too many attempts. Wait a moment and try again. |
| Clerk or the profile service rejects a Username save | We couldn’t save your Username right now. Please try again later. |
| The profile service returns a generic Nickname validation failure | Enter a Nickname of 1–32 characters within the 1,024-byte limit. |
| Sign out | We couldn’t sign you out. Please try again. |
