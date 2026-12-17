# Application development

- Write application code in TypeScript.
- Keep each change focused on the requested feature or fix.
- Use existing dependencies when they meet the feature's needs.
- Keep features client-side unless they require a backend.
- Keep UI components accessible and reusable.
- Explain significant architectural decisions and the assumptions behind them.
- Run the tests relevant to the change before calling it complete.

## Approved UI prototypes

Use the GitHub spec and tickets to hand off approved UI decisions. Keep this convention in RiichiMan and use the Matt Pocock skills as shipped.

- Preserve the approved prototype or exported visual references outside the production branch. Link the exact revision or a stable attachment in the spec. Carry the same link into each ticket that implements or reviews the affected screens.
- Turn the approved controls, navigation, placement, user-facing copy, responsive behavior, and feedback states into verifiable acceptance criteria in the relevant tickets. Record any explicitly agreed deviation alongside the design decision it changes.
- Use the prototype as a design reference and follow RiichiMan’s development conventions when writing production code.

For Accounts, an acceptance criterion could read “In the **Sign in** dialog, show **New to RiichiMan?** and a **Create an account** link in the footer below **Forgot password?**. Activating the link opens sign-up in the dialog.” [Approved Layout A prototype](https://github.com/Hugoli525/RiichiMan/blob/aab5ca17288a236b0ba79edfa4c9c409c094be78/design/riichiman-account-prototypes.html#L345-L352).

### Visual review before merge

- Compare the running app side by side with the pinned reference at matching desktop and mobile viewport sizes. Check each affected screen and state for layout, action placement, visible copy, and applicable confirmation and error feedback.
- Attach representative screenshots to the PR and record the states and viewport sizes checked. Record any approved differences in the PR and link them to the relevant design decisions.
- Add app-level assertions for agreed controls and navigation. Use the side-by-side review and screenshots to assess spacing, styling, and feedback placement.

Apply this review first to the Accounts correction. Its app-level tests should verify that **Create an account** appears inside **Sign in** and opens sign-up. [Accounts correction #33](https://github.com/Hugoli525/RiichiMan/issues/33)
