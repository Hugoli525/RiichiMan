// @vitest-environment node
import { build } from 'esbuild';
import { convertV4MiniflareOptions, Miniflare, Response } from 'miniflare';
import { beforeAll, expect, it } from 'vitest';
import { unstable_readConfig } from 'wrangler';
import { termsOfService } from '../src/features/policies/terms-of-service';

const config = unstable_readConfig({ config: 'wrangler.accounts-dev.jsonc' });
const origin = String(config.vars.ACCOUNT_AUTHORIZED_ORIGINS);
const clerkHost = 'example.clerk.accounts.dev';
const clerkApi = 'https://' + clerkHost + '/v1';
const token = 'dev-browser-fixture';
let script: string;

beforeAll(async () => {
  const bundle = await build({
    entryPoints: [config.main!],
    bundle: true,
    format: 'esm',
    conditions: ['workerd', 'worker', 'browser'],
    write: false,
  });
  script = bundle.outputFiles[0].text;
});

async function readiness(consent: boolean, termsUrl = origin + '/?policy=terms') {
  let receivedEnvironmentRequest = false;
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script,
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    cf: false,
    bindings: {
      ACCOUNT_AUTHORIZED_ORIGINS: origin,
      ACCOUNT_SIGNUP_TERMS_READY: 'true',
      ACCOUNT_TERMS_CUTOVER_AT: '2026-05-02T00:00:00Z',
      CLERK_PUBLISHABLE_KEY: 'pk_test_' + btoa(clerkHost + '$'),
      CLERK_SECRET_KEY: 'sk_test_disposable',
    },
    outboundService(request) {
      if (request.method === 'POST' && request.url === clerkApi + '/dev_browser') {
        return Response.json({ token });
      }
      if (request.method === 'GET' && request.url === clerkApi + '/environment?__dev_session=' + token) {
        receivedEnvironmentRequest = true;
        return Response.json({
          user_settings: { sign_up: { legal_consent_enabled: consent } },
          display_config: { privacy_policy_url: origin + '/?policy=privacy', terms_url: termsUrl },
        });
      }
      throw new Error('Unexpected outbound request: ' + request.url);
    },
  }));
  try {
    const response = await worker.dispatchFetch(origin + '/api/account/signup-terms');
    expect(receivedEnvironmentRequest, 'The Worker must reach the Clerk environment fixture').toBe(true);
    return { status: response.status, body: await response.json() };
  } finally {
    await worker.dispose();
  }
}

it('returns no Terms version when Clerk consent is disabled', async () => {
  expect(await readiness(false)).toEqual({ status: 200, body: { termsVersion: null } });
});

it('returns the published Terms version when Clerk requires consent and both policy URLs match', async () => {
  expect(await readiness(true)).toEqual({ status: 200, body: { termsVersion: termsOfService.version } });
});

it('returns 503 when Clerk requires consent but its Terms URL differs from the published URL', async () => {
  expect(await readiness(true, origin + '/other-terms')).toMatchObject({ status: 503 });
});
