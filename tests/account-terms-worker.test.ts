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

function profile(subject: string, nickname: string) {
  return new Request(origin + '/api/account/profile', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + subject, 'Content-Type': 'application/json' },
    body: JSON.stringify({ nickname, termsVersion: 'forged-version', acceptedAt: 1 }),
  });
}

it('recovers setup with the version bound before rollover and Clerk’s original acceptance time', async () => {
  const externalIds = new Map<string, string>();
  let failBinding = true;
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: URL | Request | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.clerk.com') return realFetch(input, init);
    const id = url.pathname.split('/').at(-1)!;
    if (!url.pathname.startsWith('/v1/sign_ups/') || ![signupId, otherSignupId].includes(id)) {
      throw new Error('Unexpected Clerk request.');
    }
    if (init?.method === 'PATCH') {
      if (failBinding) {
        failBinding = false;
        return Response.json({ errors: [{ code: 'temporary_error', message: 'Try again.' }] }, { status: 503 });
      }
      const { external_id } = JSON.parse(String(init.body)) as { external_id: string };
      externalIds.set(id, external_id);
    }
    return Response.json({
      object: 'sign_up_attempt', id, external_id: externalIds.get(id) ?? null, status: 'missing_requirements',
      required_fields: ['email_address', 'username', 'password', 'legal_accepted'],
      missing_fields: ['username', 'password'], email_address: 'fixture@example.com',
      legal_accepted_at: acceptedAt,
    });
  });

  const authenticate = async (request: Request) => {
    const subject = request.headers.get('Authorization')?.slice('Bearer '.length);
    if (!subject) return null;
    return {
      subject, username: 'east-wind', createdAt: acceptedAt + 5000, legalAcceptedAt: acceptedAt,
      externalId: subject === 'user_termsfirst' ? externalIds.get(signupId) : null,
    };
  };
  const oldWorker = createAccountWorker(authenticate, policyFixtures);
  const currentWorker = createAccountWorker(authenticate, newerPolicies);
  const env = environment();
  expect((await oldWorker.fetch(receipt('terms-fixture-2', signupId, 'https://other.example'), env)).status).toBe(403);
  await migrate('0002_account_terms.sql');

  expect((await oldWorker.fetch(receipt('terms-fixture-2'), env)).status).toBe(503);
  expect((await currentWorker.fetch(receipt('terms-fixture-2'), env)).status).toBe(204);
  expect((await currentWorker.fetch(receipt('terms-fixture-3'), env)).status).toBe(409);
  expect((await currentWorker.fetch(receipt('terms-fixture-2', otherSignupId), env)).status).toBe(409);
  expect((await currentWorker.fetch(profile('user_unbound', 'Unbound'), env)).status).toBe(409);

  // Disabling the gate during rollout still lets a completed Clerk account claim its receipt.
  const login = () => currentWorker.fetch(profile('user_termsfirst', 'East'), {
    ...env, ACCOUNT_SIGNUP_TERMS_READY: 'false',
  });
  await local.env.ACCOUNTS.prepare(`
    CREATE TRIGGER fail_terms_profile BEFORE INSERT ON account_profiles
    WHEN NEW.clerk_user_id = 'user_termsfirst'
    BEGIN SELECT RAISE(ABORT, 'Simulated write failure'); END
  `).run();
  expect((await login()).status).toBe(503);
  await local.env.ACCOUNTS.prepare('DROP TRIGGER fail_terms_profile').run();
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
  const authenticate = async (request: Request) => {
    const subject = request.headers.get('Authorization')!.slice('Bearer '.length);
    return {
      subject, username: 'east-wind', legalAcceptedAt: null,
      createdAt: subject.startsWith('user_legacy') ? cutover - 1000 : cutover + 1000,
    };
  };
  const stages = [
    { policies: {}, ready: 'true', newProfileStatus: 201 },
    { policies: { privacy: policyFixtures.privacy }, ready: 'true', newProfileStatus: 201 },
    { policies: { terms: policyFixtures.terms }, ready: 'true', newProfileStatus: 201 },
    { policies: policyFixtures, ready: 'false', newProfileStatus: 201 },
    { policies: policyFixtures, ready: 'true', newProfileStatus: 409 },
  ] as const;
  for (const [index, { policies, ready, newProfileStatus }] of stages.entries()) {
    const worker = createAccountWorker(authenticate, policies);
    const env = { ...environment(), ACCOUNT_SIGNUP_TERMS_READY: ready };
    const response = await worker.fetch(profile('user_legacy' + index, 'East'), env);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ nickname: 'East', username: 'east-wind' });
    expect((await worker.fetch(profile('user_new' + index, 'East'), env)).status).toBe(newProfileStatus);
  }
});
