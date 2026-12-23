# Policy review and publication

The [Privacy Policy draft](privacy-policy-draft.md) and [Terms of Service draft](terms-of-service-draft.md) contain paired English and Traditional Chinese text for owner review. They are stored under `docs/`, outside the site's published assets. The application catalog starts empty.

## Owner review

- Confirm the legal operator name, country or region, and a working public contact that can receive policy questions and privacy requests.
- Confirm request handling in practice, including identity checks, who acts on requests, account closure and deletion in Clerk and D1, any limits, and how backup copies expire. Confirm applicable privacy disclosures, including any legal bases, processing locations, local rights, and retention details required for the site.
- Confirm Account eligibility against the operator's applicable requirements and [Clerk's customer terms](https://clerk.com/legal/standard-terms). Check that the Terms draft reflects the operator's actual practices for Account suspension, termination, and changes to the service.
- Verify the planned Terms acceptance records against the shipped implementation. Decide how to handle abandoned attempts and how long to retain those records.
- Review both translations together for equivalent meaning, replace bracketed fields, and approve both before publishing either language of that document.

## Publication

1. Give each approved bilingual document its own version identifier and effective date. Record the date in `YYYY-MM-DD` form. Save both exact approved texts together under `docs/policies/`, with the document kind and version in the filename and the effective date in the file. Preserve that file when publishing a later version.
2. Add the approved bilingual document and its shared metadata to `publishedPolicies` in [policy-publication.ts](../../src/features/policies/policy-publication.ts). Replace the active entry for that document when it changes. The footer and direct URL use the active entry independently for each document. Stable first-party URLs are `https://riichiman.com/?policy=privacy` and `https://riichiman.com/?policy=terms`.
3. Verify the footer and direct URL in English and Traditional Chinese for each published document. Follow the [sign-up agreement rollout](signup-agreement-rollout.md) once both documents are available.

## Draft evidence

- RiichiMan uses Clerk for Account authentication and Cloudflare D1 for the stable Account ID, its mapping to the Clerk user ID, and Nickname. The Account code also stores a pending Nickname locally and clears it after successful setup. Language and Auto order are stored locally. The calculator and practice tools work for Guests. [Account decisions](../adr/0001-use-clerk-hobby-for-accounts.md), [D1 decision](../adr/0002-store-account-profiles-in-d1.md), [Clerk cookies](https://clerk.com/docs/guides/how-clerk-works/cookies), [Clerk Data Processing Addendum](https://clerk.com/legal/dpa)
- During enabled sign-up, D1 temporarily stores the Clerk sign-up identifier, a generated receipt identifier, the agreed Terms version, and Clerk's acceptance time in Unix milliseconds. Clerk transfers the receipt identifier to the User on completion. RiichiMan saves the version and time against the stable Account ID and removes the temporary receipt in the same transaction. Incomplete sign-ups can still have a pending receipt. Confirm how those pending receipts are retained before activation.
- The production `riichiman.com` Web Analytics configuration was checked read-only for #55. Automatic beacon injection is enabled, the active rule covers the site, and `ruleset.lite` is true. Cloudflare documents the regional mode as excluding visitors whose estimated location is the EEA, the United Kingdom, or Switzerland. The beacon measures page performance without browser storage, and Cloudflare discards the IP address it receives handling that beacon request. These findings describe the beacon. The site's Account, hosting, and security services process their own requests. [Web Analytics configuration](https://developers.cloudflare.com/web-analytics/get-started/), [RUM beacon](https://developers.cloudflare.com/web-analytics/get-started/rum-beacon/), [Cloudflare Privacy Policy](https://www.cloudflare.com/privacypolicy/)
- D1 supports point-in-time recovery. Confirm what the operator will do with data requests and how long production data and backups remain available before stating a retention period. [D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/)
