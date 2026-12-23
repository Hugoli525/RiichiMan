# RiichiMan PR #58 visual evidence

These comparisons use approved prototypes and local Guest views with sample policy text. Screenshots of individual components are cropped to the component. Dimensions in the table are the browser viewports in CSS pixels.

| State | Viewport | Approved reference | Implementation |
| --- | --- | --- | --- |
| Footer with unpublished policies | 1440 × 1000 | [Variant B](desktop-variant-b-footer-unpublished.png) | [Desktop](desktop-implementation-footer-unpublished.png) |
| Footer with unpublished policies | 390 × 844 | [Variant B](mobile-variant-b-footer-unpublished.png) | [Mobile](mobile-implementation-footer-unpublished.png) |
| Footer with both policies | 1440 × 900 | [Variant B](desktop-variant-b-footer.png) | [Desktop](desktop-implementation-footer.png) |
| Footer with both policies | 390 × 844 | [Variant B](mobile-variant-b-footer.png) | [Mobile](mobile-implementation-footer.png) |
| Privacy Policy opened from the footer | 1440 × 900 | [Variant B](desktop-variant-b-privacy-reader.png) | [Desktop](desktop-implementation-privacy-reader.png) |
| Privacy Policy opened from the footer | 390 × 844 | [Variant B](mobile-variant-b-privacy-reader.png) | [Mobile](mobile-implementation-privacy-reader.png) |
| Sign-up email step in English | 1440 × 900 | [Variant A](desktop-variant-a-email.png) | [Desktop](desktop-implementation-email.png) |
| Sign-up email step in Traditional Chinese | 375 × 667 | [Variant A](mobile-variant-a-email.png) | [Mobile](mobile-implementation-email.png) |
| Terms opened from sign-up in Traditional Chinese | 375 × 667 | [Variant A](mobile-variant-a-terms.png) | [Mobile](mobile-implementation-terms.png) |
| Sign-up validation before agreement | 1440 × 900 | | [English desktop](desktop-implementation-missing-agreement.png) |
| Sign-up validation before agreement | 375 × 667 | | [Traditional Chinese mobile](mobile-implementation-missing-agreement.png) |

The implementation adds the approved copyright year and required Terms checkbox. Policy readers show the version, effective date, and fixture text. The sign-up reader’s return button takes the Guest back to the email step. The validation screenshots show the inline error above the send-code button.

The original comparisons used Variant B `033816c6d513d0d947fa995e40aca6157613367a` and Variant A `c26334bf44fa629d163d09028cee21ab5bebeae8`. Implementation captures came from [#54](https://github.com/Hugoli525/RiichiMan/issues/54) at `7f29c02`, [#55](https://github.com/Hugoli525/RiichiMan/issues/55) at `9c0dc31`, and [#56](https://github.com/Hugoli525/RiichiMan/issues/56) at `b1ee593`. The footer and footer policy reader were also checked at 320 × 720.
