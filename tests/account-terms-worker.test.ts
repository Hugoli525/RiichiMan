// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createAccountWorker, type AccountWorkerEnv } from '../src/features/accounts/account-worker';
import { policyFixtures } from './site-policy-fixtures';

const origin = 'http://127.0.0.1:8794';
const cutover = Date.parse('2026-05-02T00:00:00Z');
const acceptedAt = Date.parse('2026-05-02T00:19:31.323Z');
const signupId = 'sua_termsfirst';
const otherSignupId = 'sua_termstoo';
const newerPolicies = {
  ...policyFixtures, terms: { ...policyFixtures.terms, version: 'terms-fixture-3' },
};
let local: Awaited<ReturnType<typeof getPlatformProxy<AccountWorkerEnv>>>;

beforeAll(async () => {
  local = await getPlatformProxy<AccountWorkerEnv>({
    configPath: 'wrangler.accounts-dev.jsonc', persist: false, remoteBindings: false, envFiles: [],
  });
  await migrate('0001_account_profiles.sql');
  await migrate('0002_account_terms.sql');
  await migrate('0003_pending_signup_terms_lookup.sql');
});

afterAll(async () => local?.dispose());
afterEach(() => vi.unstubAllGlobals());

async function migrate(file: string) {
  const sql = await readFile(new URL('../migrations/' + file, import.meta.url), 'utf8');
  await local.env.ACCOUNTS.batch(sql.split(';').filter((statement) => statement.trim())
    .map((statement) => local.env.ACCOUNTS.prepare(statement)));
}

function environment() {
  return {
    ...local.env,
    ACCOUNT_AUTHORIZED_ORIGINS: origin,
    ACCOUNT_SIGNUP_TERMS_READY: 'true',
    ACCOUNT_TERMS_CUTOVER_AT: new Date(cutover).toISOString(),
    CLERK_PUBLISHABLE_KEY: 'pk_test_' + btoa('example.clerk.accounts.dev$'),
    CLERK_SECRET_KEY: 'sk_test_disposable',
  };
}

function receipt(version: string, attempt = signupId, requestOrigin = origin) {
  return new Request(origin + '/api/account/signup-terms', {
    method: 'POST',
    headers: { Origin: requestOrigin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ signupId: attempt, termsVersion: version, acceptedAt: 1 }),
  });
}

function readiness() {
  return new Request(origin + '/api/account/signup-terms');
}

function clerkEnvironment(enabled: boolean) {
  return Response.json({
    user_settings: { sign_up: { legal_consent_enabled: enabled } },
    display_config: {
      privacy_policy_url: origin + '/?policy=privacy',
      terms_url: origin + '/?policy=terms',
    },
  });
}

function mockClerkEnvironment(enabled: boolean) {
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: URL | Request | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'example.clerk.accounts.dev') return realFetch(input, init);
    if (url.pathname === '/v1/dev_browser' && init?.method === 'POST') {
      return Response.json({ token: 'dev-browser-fixture' });
    }
    if (url.pathname === '/v1/environment' && url.searchParams.get('__dev_session') === 'dev-browser-fixture') {
      return clerkEnvironment(enabled);
    }
    throw new Error('Unexpected Clerk request.');
  });
}

function profile(subject: string, nickname: string) {
  return new Request(origin + '/api/account/profile', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + subject, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname, termsVersion: 'forged-version', acceptedAt: 1, legalAcceptedAt: null, createdAt: 1 }),
  });
}

it('offers the approved Terms version only when the release gate is ready', async () => {
  const worker = createAccountWorker();
  const env = environment();
  const staged = await worker.fetch(readiness(), { ...env, ACCOUNT_SIGNUP_TERMS_READY: undefined });
  expect(await staged.json()).toEqual({ termsVersion: null });

  mockClerkEnvironment(true);
  const ready = await worker.fetch(readiness(), env);
  expect(await ready.json()).toEqual({ termsVersion: '1.0' });
});

it('keeps the email-only flow before cutover, without contacting Clerk', async () => {
  const worker = createAccountWorker(undefined, policyFixtures);
  const env = { ...environment(), ACCOUNT_TERMS_CUTOVER_AT: '2099-05-02T00:00:00Z' };
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const response = await worker.fetch(readiness(), env);
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  expect(await response.json()).toEqual({ termsVersion: null });
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps sign-up and profile setup available after cutover while Clerk consent is disabled', async () => {
  mockClerkEnvironment(false);
  const worker = createAccountWorker(async () => ({
    subject: 'user_clerk_off', username: 'east-wind', createdAt: acceptedAt, legalAcceptedAt: null,
  }), policyFixtures);
  const env = environment();
  const response = await worker.fetch(readiness(), env);
  expect(await response.json()).toEqual({ termsVersion: null });
  expect((await worker.fetch(profile('user_clerk_off', 'East'), env)).status).toBe(201);
});

it('retries a failed profile insert after Clerk consent turns on for a staged Account', async () => {
  const worker = createAccountWorker(async () => ({
    subject: 'user_staged', username: 'east-wind', createdAt: cutover + 1000, legalAcceptedAt: null,
  }), policyFixtures);
  const env = environment();
  const save = () => worker.fetch(profile('user_staged', 'East'), env);
  mockClerkEnvironment(false);
  expect(await (await worker.fetch(readiness(), env)).json()).toEqual({ termsVersion: null });
  await local.env.ACCOUNTS.prepare(`
    CREATE TRIGGER fail_staged_profile BEFORE INSERT ON account_profiles
    WHEN NEW.clerk_user_id = 'user_staged'
    BEGIN SELECT RAISE(ABORT, 'Simulated write failure'); END
  `).run();
  try {
    expect((await save()).status).toBe(503);
  } finally {
    await local.env.ACCOUNTS.prepare('DROP TRIGGER fail_staged_profile').run();
  }
  vi.unstubAllGlobals();
  mockClerkEnvironment(true);
  expect(await (await worker.fetch(readiness(), env)).json()).toEqual({ termsVersion: 'terms-fixture-2' });
  expect((await save()).status).toBe(201);
  expect(await (await save()).json()).toEqual({ nickname: 'East', username: 'east-wind' });
});

it.each([
  { missing: 'creation time', createdAt: undefined, legalAcceptedAt: acceptedAt },
  { missing: 'acceptance field', createdAt: acceptedAt, legalAcceptedAt: undefined },
])('rejects profile setup when Clerk omits the $missing', async ({ createdAt, legalAcceptedAt }) => {
  const worker = createAccountWorker(async () => ({
    subject: 'user_incomplete', username: 'east-wind', createdAt, legalAcceptedAt,
  }), policyFixtures);
  expect((await worker.fetch(profile('user_incomplete', 'East'), environment())).status).toBe(503);
});

it('requires a receipt for an accepted Account even during rollback', async () => {
  const worker = createAccountWorker(async () => ({
    subject: 'user_accepted', username: 'east-wind', createdAt: acceptedAt + 1000, legalAcceptedAt: acceptedAt,
  }), policyFixtures);
  const env = { ...environment(), ACCOUNT_SIGNUP_TERMS_READY: 'false' };
  const response = await worker.fetch(profile('user_accepted', 'East'), env);
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({ error: 'termsReceiptMissing' });
});

it('does not silently fall back to legacy setup for an invalid cutover', async () => {
  const worker = createAccountWorker(async () => ({
    subject: 'user_invalid_cutover', username: 'east-wind', createdAt: acceptedAt, legalAcceptedAt: null,
  }), policyFixtures);
  const env = { ...environment(), ACCOUNT_TERMS_CUTOVER_AT: 'invalid' };
  expect((await worker.fetch(readiness(), env)).status).toBe(503);
  expect((await worker.fetch(profile('user_invalid_cutover', 'East'), env)).status).toBe(503);
});

it.each(['/v1/dev_browser', '/v1/environment'])('rejects a Clerk redirect at %s without following it', async (redirect) => {
  const worker = createAccountWorker(undefined, policyFixtures);
  const fetch = vi.fn(async (input: string | URL, _options: RequestInit) => {
    const path = new URL(input).pathname;
    if (path === redirect) {
      return new Response(null, { status: 302, headers: { Location: 'https://other.example/' } });
    }
    return Response.json({ token: 'dev-browser-fixture' });
  });
  vi.stubGlobal('fetch', fetch);
  expect((await worker.fetch(readiness(), environment())).status).toBe(503);
  expect(fetch).toHaveBeenCalledTimes(redirect === '/v1/dev_browser' ? 1 : 2);
  expect(fetch.mock.calls.every(([, options]) => options.redirect === 'manual')).toBe(true);
});

it('checks the production Clerk environment without a Development token and rejects incompatible settings', async () => {
  const production = 'https://riichiman.com';
  const request = new Request(production + '/api/account/signup-terms');
  const worker = createAccountWorker(undefined, policyFixtures);
  const env = {
    ...environment(), ACCOUNT_AUTHORIZED_ORIGINS: production,
    CLERK_PUBLISHABLE_KEY: 'pk_live_' + btoa('clerk.riichiman.com$'),
  };
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({
    user_settings: { sign_up: { legal_consent_enabled: true } },
    display_config: {
      privacy_policy_url: production + '/?policy=privacy',
      terms_url: production + '/?policy=terms',
    },
  })).mockResolvedValueOnce(clerkEnvironment(true))
    .mockResolvedValueOnce(Response.json({ user_settings: { sign_up: {} } }));
  vi.stubGlobal('fetch', fetch);
  expect(await (await worker.fetch(request, env)).json()).toEqual({ termsVersion: 'terms-fixture-2' });
  expect(String(fetch.mock.calls[0][0])).toBe('https://clerk.riichiman.com/v1/environment');
  expect((await worker.fetch(request, env)).status).toBe(503);
  expect((await worker.fetch(request, env)).status).toBe(503);
});

it('recovers setup with the version bound before rollover and Clerk’s original acceptance time', async () => {
  let completed = false;
  let expired = false;
  let ambiguous = false;
  mockClerkEnvironment(true);
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: URL | Request | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.clerk.com') return realFetch(input, init);
    const id = url.pathname.split('/').at(-1)!;
    if (!url.pathname.startsWith('/v1/sign_ups/') || ![signupId, otherSignupId].includes(id)) {
      throw new Error('Unexpected Clerk request.');
    }
    if (init?.method !== 'GET') throw new Error('Unexpected Clerk write.');
    if (expired) return Response.json({ errors: [{ code: 'resource_not_found' }] }, { status: 404 });
    return Response.json({
      object: 'sign_up_attempt', id, external_id: null, status: completed ? 'complete' : 'missing_requirements',
      created_user_id: completed ? (ambiguous ? 'user_termsfirst' : id.replace('sua_', 'user_')) : null,
      required_fields: ['email_address', 'username', 'password', 'legal_accepted'],
      missing_fields: completed ? [] : ['username', 'password'], email_address: 'fixture@example.com',
      legal_accepted_at: acceptedAt,
    });
  });

  const authenticate = async (request: Request) => {
    const subject = request.headers.get('Authorization')?.slice('Bearer '.length);
    if (!subject) return null;
    return { subject, username: 'east-wind', createdAt: acceptedAt + 5000, legalAcceptedAt: acceptedAt };
  };
  const oldWorker = createAccountWorker(authenticate, policyFixtures);
  const currentWorker = createAccountWorker(authenticate, newerPolicies);
  const env = environment();
  expect(await (await oldWorker.fetch(readiness(), env)).json()).toEqual({ termsVersion: 'terms-fixture-2' });
  expect((await oldWorker.fetch(receipt('terms-fixture-2', signupId, 'https://other.example'), env)).status).toBe(403);

  expect((await oldWorker.fetch(receipt('terms-fixture-2'), env)).status).toBe(204);
  expect((await currentWorker.fetch(receipt('terms-fixture-2'), env)).status).toBe(204);
  expect((await currentWorker.fetch(receipt('terms-fixture-3'), env)).status).toBe(409);
  expect((await currentWorker.fetch(receipt('terms-fixture-2', otherSignupId), env)).status).toBe(409);
  expect((await currentWorker.fetch(profile('user_unbound', 'Unbound'), env)).status).toBe(409);

  expect((await currentWorker.fetch(receipt('terms-fixture-3', otherSignupId), env)).status).toBe(204);
  completed = true;
  expect((await currentWorker.fetch(profile('user_unbound', 'Unbound'), env)).status).toBe(409);

  // Disabling the gate during rollout still lets a completed Clerk account claim its receipt.
  const login = () => currentWorker.fetch(profile('user_termsfirst', 'East'), {
    ...env, ACCOUNT_SIGNUP_TERMS_READY: 'false',
  });
  ambiguous = true;
  expect((await login()).status).toBe(409);
  ambiguous = false;
  expired = true;
  expect((await login()).status).toBe(409);
  expired = false;
  await local.env.ACCOUNTS.prepare(`
    CREATE TRIGGER fail_terms_profile BEFORE INSERT ON account_profiles
    WHEN NEW.clerk_user_id = 'user_termsfirst'
    BEGIN SELECT RAISE(ABORT, 'Simulated write failure'); END
  `).run();
  expect((await login()).status).toBe(503);
  await local.env.ACCOUNTS.prepare('DROP TRIGGER fail_terms_profile').run();
  expired = true;
  const retries = await Promise.all([login(), login()]);
  expect(retries.map(({ status }) => status).sort()).toEqual([200, 201]);
  expect(await retries[0].json()).toEqual({ username: 'east-wind', nickname: 'East' });
  expect(await local.env.ACCOUNTS.prepare(
    'SELECT account_id, terms_version, terms_accepted_at FROM account_profiles WHERE clerk_user_id = ?',
  ).bind('user_termsfirst').all()).toMatchObject({
    results: [{ account_id: expect.any(String), terms_version: 'terms-fixture-2', terms_accepted_at: acceptedAt }],
  });
});

it('keeps legacy profile setup available across each staged publication state', async () => {
  mockClerkEnvironment(true);
  const authenticate = async (request: Request) => {
    const subject = request.headers.get('Authorization')!.slice('Bearer '.length);
    return {
      subject, username: 'east-wind', legalAcceptedAt: null,
      createdAt: subject.startsWith('user_legacy') ? cutover - 1000 : cutover + 1000,
    };
  };
  const stages = [
    { policies: {}, ready: 'true', termsVersion: null },
    { policies: { privacy: policyFixtures.privacy }, ready: 'true', termsVersion: null },
    { policies: { terms: policyFixtures.terms }, ready: 'true', termsVersion: null },
    { policies: policyFixtures, ready: 'false', termsVersion: null },
    { policies: policyFixtures, ready: 'true', termsVersion: 'terms-fixture-2' },
  ] as const;
  for (const [index, { policies, ready, termsVersion }] of stages.entries()) {
    const worker = createAccountWorker(authenticate, policies);
    const env = { ...environment(), ACCOUNT_SIGNUP_TERMS_READY: ready };
    expect(await (await worker.fetch(readiness(), env)).json())
      .toEqual({ termsVersion });
    const response = await worker.fetch(profile('user_legacy' + index, 'East'), env);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ nickname: 'East', username: 'east-wind' });
    if (!termsVersion) expect((await worker.fetch(profile('user_new' + index, 'East'), env)).status).toBe(201);
  }
});
