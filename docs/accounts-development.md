# Run Accounts locally

Use the Clerk Development instance. In Clerk, require a verified email address, a Username, and a password. Enable email verification by code during sign-up. Set Username length to 4–32 and allow all-digit Usernames. Allow password sign-in with either Username or email address, and disable standalone email-code sign-in. Turn off Device Trust and disable delivery of the **New device sign-in** email template separately. Email verification by code remains enabled for sign-up. Production's Wrangler configuration remains independent of this local setup.

Install the dependencies with `npm ci`. In an ignored file named `.env.clerk.local` at the repository root, set `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` to the matching Development keys from Clerk. Vite only receives the publishable key.

Build the app and start the Worker from the same checkout. These commands use PowerShell:

```powershell
$env:VITE_CLERK_PUBLISHABLE_KEY = node --env-file=.env.clerk.local -p "process.env.CLERK_PUBLISHABLE_KEY"
npm run build
npm exec -- wrangler d1 migrations apply ACCOUNTS --local --config wrangler.accounts-dev.jsonc
npm exec -- wrangler dev --local --config wrangler.accounts-dev.jsonc --env-file .env.clerk.local
```

Open [RiichiMan on the local Worker](http://127.0.0.1:8794/). In Clerk Development, a disposable address ending in `+clerk_test@example.com` accepts the verification code `424242`. Use a unique address and Username for each successful sign-up. Rebuild after frontend changes and reload the browser. The plain `npm run dev` command serves the tools without a Worker.

The browser calls `/api/account/profile` with the active Clerk session token. The Worker verifies the token for the configured app origin, reads the current Username and verified primary email status from Clerk, and scopes D1 reads and writes to the verified Clerk subject. D1 stores RiichiMan's internal Account ID and Nickname. A unique Clerk subject and a single insert that ignores duplicate subjects make profile completion safe to retry.

`npm test` exercises the app and the Worker HTTP handler with an isolated local D1 database. Local Clerk checks use the isolated Development instance.

## Check the Accounts dialog in a browser

From the repository root, run the following commands after installing the dependencies with `npm ci`.

```sh
npm exec -- playwright install --only-shell chromium
npm run test:browser
```

On Linux, add `--with-deps` to the install command if Chromium's system dependencies are missing. The suite starts a local Vite server on port 5184. Its Account fixture starts as a Guest by default and can start with a synthetic signed-in Account. The fixture runs without Clerk keys, a Worker, a D1 database, or email delivery. The **Browser checks** PR workflow runs the same suite independently of deployment.

The tests check dialog centering, scrolling within the dialog at short heights, draft and focus retention on resize, focus restoration on close, and cancellation of password reset while signed in.

### Review signed-in Account screens

Start Vite from the repository root.

```sh
npm run dev -- --host 127.0.0.1 --strictPort
```

Open the [signed-in fixture](http://127.0.0.1:5183/tests/browser/accounts.html?account=signed-in). Open the **Account** menu and select **Account settings**, **Change password**, and **Forgot password?** to reach the **Reset your password?** confirmation. Select **Cancel** to return to **Change password** while staying signed in. Open the fixture URL again to restart the review.

Use the browser's responsive mode to review each dialog at 1440 × 900 for desktop and 375 × 667 for mobile. Follow the visual review checklist when comparing with the approved prototype and capturing screenshots. [Visual review checklist](agents/development.md#visual-review-before-merge) · [Reference screenshots](https://github.com/Hugoli525/RiichiMan/blob/bc68d6bb07d9e89bd05bc5d8f02318570a14033f/design/account-password-controls/review/README.md)

## Launch Accounts on riichiman.com

Use the Clerk Production instance for `riichiman.com`. Verify the DNS records in Clerk and check that the Production instance has the same sign-up, password sign-in, Username, and recovery settings as the Development instance described above.

Confirm Cloudflare Workers Builds uses `main` for the production branch and `npx wrangler preview` as the Preview command. Accounts on the production build are enabled on `https://riichiman.com`.

In Cloudflare Workers Builds, set the Production deploy command to `npm run deploy:production`. Set the Production build variable `VITE_CLERK_PUBLISHABLE_KEY` to the Clerk Production publishable key. For the first deployment, add `CLERK_SECRET_KEY` as a masked Production build secret. The deploy command uploads both Clerk keys as Worker runtime secrets alongside the Worker code. Keep the secret key in Cloudflare.

After the first deployment, verify that `CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` appear under the production Worker's Variables and Secrets. Remove the temporary `CLERK_SECRET_KEY` entry and any duplicate `CLERK_PUBLISHABLE_KEY` entry from the Production build settings once the runtime bindings are in place. Keep `VITE_CLERK_PUBLISHABLE_KEY` for future builds. Subsequent deployments inherit the runtime secrets. Hosted branch builds serve the guest app and localhost uses Clerk Development.

Confirm the `ACCOUNTS` binding points to the intended production database. Apply the existing migration from the Accounts branch before deploying the Worker.

```powershell
npm exec -- wrangler d1 migrations apply ACCOUNTS --remote --config wrangler.jsonc
```

After the production deployment, open an Account using an inbox you control. Verify that the email code arrives, the profile appears, and a Nickname edit survives reload. Sign out and verify password recovery with the same Account.
