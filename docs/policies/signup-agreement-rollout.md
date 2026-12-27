# Sign-up agreement rollout

Production activation is pending. The owner approved both bilingual texts and the [v1.0 archives](README.md) record them. Confirm the provisional effective date before launch. Complete the remaining [owner review](README.md#owner-review), including the legal operator and region, the working public contact, request verification, Account deletion, and retention of pending receipts and backups.

## Readiness checks

With the build flag off, the existing sign-up opens without a readiness request. With it on, the email step reads `GET /api/account/signup-terms` on opening and before a new attempt. The Worker returns `{"termsVersion":null}` until the Worker flag is on, the cutover has arrived, both bilingual documents are published, and Clerk requires legal consent. A disabled Clerk setting keeps the email-only flow available, including profile setup. A ready response contains the published Terms version. The browser must have that exact version and both policies.

The Worker reads Clerk's [Frontend API environment](https://clerk.com/docs/reference/frontend-api) for the configured publishable key. It checks `user_settings.sign_up.legal_consent_enabled` and both legal reader URLs against the current site. Development uses a temporary DevBrowser token for this request only. Production reads the environment directly. The response is uncached and contains only the version or null. Unavailable settings, incorrect URLs, or an invalid cutover block new sign-ups. A stale page prompts the Guest to reload. Sign-in and recovery do not depend on this check.

Before sending a code, the browser checks that the new Clerk attempt's required fields match the form. For an agreement, the Worker checks the current version, native requirement, and Clerk acceptance time before saving the first receipt in D1. The Worker reads the Clerk attempt without updating it. A retry with the same receipt can finish across a policy change.

Clerk enforces consent before sign-up completes. For profile setup, the Worker uses the authenticated Clerk User's acceptance time to find pending receipts in D1. It reads each candidate with `signUps.get` and requires exactly one completed attempt with the User's ID and the same acceptance time. It stores that verified link in D1 before profile creation, so a failed insert can be retried even if Clerk later removes the attempt. If the attempt is unavailable before verification, setup needs manual review. Confirm Clerk's retention window before production activation. [Clerk sign-up fields](https://clerk.com/docs/react/reference/objects/sign-up-future)

An explicit `null` lets a player who signed up while consent was disabled finish setup even after activation. A User created at or after the cutover with an acceptance timestamp needs the matching receipt, including during rollback. Missing Clerk data blocks setup. [Clerk User fields](https://clerk.com/docs/reference/backend/types/backend-user) · [Clerk legal acceptance](https://clerk.com/docs/guides/development/custom-flows/authentication/legal-acceptance)

## Clerk Development rehearsal

Run the rehearsal in an interactive terminal from the repository root. Use Node.js 26, the [local Accounts setup](../accounts-development.md) and a dedicated Clerk Development instance with test mode enabled. Put the matching `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` in the ignored `.env.clerk.local` file. Sign in to the Clerk Dashboard with permission to edit **Development → Legal**. Reserve port 8794 for this run.

```sh
npm ci
npm exec -- playwright install chromium
npm run rehearse:signup
```

The command verifies the Development keys against Clerk's instance and domain, reads the legal settings, starts a loopback Worker and applies the migrations to a fresh local D1 database. Chromium uses [Clerk Testing Tokens](https://clerk.com/docs/guides/development/testing/overview#testing-tokens) and disposable test addresses. The command checks the Terms and Privacy readers against both approved translations before requesting any settings changes.

Follow the prompts in the [Clerk Dashboard](https://clerk.com/docs/guides/secure/legal-compliance). The command uses the Dashboard for edits because the project keys support reading the settings and the installed Backend SDK lacks those write fields.

1. Confirm the Development Frontend API hostname under **Domains**. Record the original **Require express consent to legal documents** value and both URLs, including blank values. Confirm that you can restore all three. If prompted, disable consent. Save and press Enter for a fresh settings read.
2. The command completes email-only sign-up and tests both sides of the cutover. When prompted, set the Terms URL to `http://127.0.0.1:8794/?policy=terms` and the Privacy URL to `http://127.0.0.1:8794/?policy=privacy`. Enable express consent, save and press Enter.
3. With consent on, the command checks each missing policy in turn. It then checks that unchecked submission sends no code and that Clerk independently blocks [missing legal acceptance](https://clerk.com/docs/guides/development/custom-flows/authentication/legal-acceptance). It changes the local catalog while a sign-up is open, simulates a failed profile save and verifies that retry saves one profile with the original version and timestamp. It checks the new version on a fresh Account and tests sign-in and email-code recovery on the existing Account.
4. At the restoration prompt, restore the original consent setting and both URLs, save and press Enter. The command rereads all three settings, verifies removal of the run's disposable Users and stops the browser and Worker. A failed check or cleanup returns a nonzero exit code.

Stay at the terminal through cleanup, including after a failure or Ctrl+C. If the process stops before cleanup finishes, restore the recorded values in the same Development instance and reopen **Legal** to confirm them. For each Username printed by the command, look up the exact address `<Username>+clerk_test@example.com`. Confirm the Username, address and creation time before deleting a matching test User, then repeat the lookup. Check that the local Worker stopped. Record the last completed check and cleanup result without keys, passwords or tokens.

The rehearsal runs only on explicit invocation. The [password and reverification checklist](../accounts-development.md#smoke-test-clerk-development) is a separate exercise.

## Production activation

1. Complete the Development rehearsal and owner approval. Confirm the authorized rollout window and that the Clerk settings and Worker build both refer to the RiichiMan Production instance.
2. Apply `0002_account_terms.sql` and `0003_pending_signup_terms_lookup.sql` to the production `ACCOUNTS` binding before deploying the agreement writer. Ship the approved bilingual catalog with `VITE_SIGNUP_TERMS_READY` off. Check the two stable production policy links in both languages and confirm that the existing sign-up, sign-in, and recovery flows work.
3. Save the current Clerk Production **Legal** settings for rollback. Prepare a main-branch Workers Build with `VITE_SIGNUP_TERMS_READY=true` and `ACCOUNT_TERMS_CUTOVER_AT` set to the UTC ISO 8601 time when the new flow will open. The production deploy command passes the same readiness variable to the Worker along with the cutover. The Worker also checks the published catalog and the Clerk attempt's native legal requirement.
4. Within the agreed window, deploy the ready build and verify that the endpoint returns a null version while Clerk consent is disabled. At or after the cutover, set the Clerk URLs to the approved first-party readers and enable express consent. Verify that the endpoint returns the published version and a fresh email step shows both links and the unchecked agreement. Verify that a stale form asks the Guest to reload before sending a code, then check a newly created Account's audited version and time and an existing Account's sign-in and recovery.

For rollback, restore the prior Clerk legal configuration and deploy with `VITE_SIGNUP_TERMS_READY=false` in the same maintenance window. Keep the cutover, receipt-aware Worker code, and additive migrations through rollback. They let accepted attempts finish and preserve recorded agreements. Verify the previously available sign-up flow and an accepted attempt after rollback. Keep the original cutover when reactivating so Accounts with pending receipts still require proof. Accounts created while Clerk consent was disabled can finish setup with an explicit null acceptance time.

For subsequent policy revisions, publish the new bilingual version and keep the original activation cutover. Existing Accounts retain the version they accepted. Attempts with a bound receipt can finish with the original version. A stale form starting a fresh attempt prompts the Guest to reload and review the current Terms.
