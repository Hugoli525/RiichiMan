// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { getPlatformProxy } from 'wrangler';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { createAccountWorker, type AccountWorkerEnv } from '../src/features/accounts/account-worker';

let localWorker: Awaited<ReturnType<typeof getPlatformProxy<AccountWorkerEnv>>>;
const clerkUsernames = new Map<string, string>();
const worker = createAccountWorker(async (request) => {
  switch (request.headers.get('Authorization')) {
    case 'Bearer creator': return { subject: 'user_creator', username: 'East-WIND' };
    case 'Bearer other': return { subject: 'user_other', username: 'southwind' };
    case 'Bearer graphemes': return { subject: 'user_graphemes', username: 'grapheme-tester' };
    case 'Bearer bytes': return { subject: 'user_bytes', username: 'byte-tester' };
    case 'Bearer editor': return { subject: 'user_editor', username: 'West-WIND' };
    case 'Bearer bystander': return { subject: 'user_bystander', username: 'northwind' };
    case 'Bearer new': return { subject: 'user_new', username: 'new-player' };
    case 'Bearer update-limits': return { subject: 'user_update_limits', username: 'limits' };
    default: {
      const subject = request.headers.get('Authorization')?.replace('Bearer ', '');
      const username = subject && clerkUsernames.get(subject);
      return subject && username ? { subject, username } : null;
    }
  }
});

beforeAll(async () => {
  localWorker = await getPlatformProxy<AccountWorkerEnv>({
    configPath: 'wrangler.accounts-dev.jsonc', persist: false, remoteBindings: false, envFiles: [],
  });
  const migration = await readFile(new URL('../migrations/0001_account_profiles.sql', import.meta.url), 'utf8');
  await localWorker.env.ACCOUNTS.prepare(migration).run();
});

afterAll(async () => localWorker?.dispose());

afterEach(() => {
  clerkUsernames.clear();
  vi.unstubAllGlobals();
});

function profile(token?: string, body?: Record<string, string>, method = body ? 'POST' : 'GET') {
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request('https://example.test/api/account/profile', {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  }), { ...localWorker.env, CLERK_SECRET_KEY: 'sk_test_disposable' });
}

function mockClerkUsernames() {
  const fetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: URL | Request | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== 'api.clerk.com') return fetch(input, init);
    if (init?.method === 'GET' && url.pathname === '/v1/users') {
      const requested = url.searchParams.get('username')?.toLowerCase();
      return Response.json([...clerkUsernames].filter(([, name]) => name.toLowerCase() === requested)
        .map(([id, username]) => ({ object: 'user', id, username })));
    }
    if (init?.method === 'PATCH' && url.pathname.startsWith('/v1/users/')) {
      const subject = url.pathname.split('/').at(-1)!;
      const { username } = JSON.parse(String(init.body)) as { username: string };
      if ([...clerkUsernames].some(([id, name]) => id !== subject && name.toLowerCase() === username.toLowerCase())) {
        return Response.json({ errors: [{ code: 'form_identifier_exists', message: 'already exists',
          meta: { param_name: 'username' } }] }, { status: 422 });
      }
      if (!clerkUsernames.has(subject)) throw new Error('Unexpected Clerk subject.');
      clerkUsernames.set(subject, username);
      return Response.json({ object: 'user', id: subject, username });
    }
    throw new Error('Unexpected Clerk request.');
  });
}

it('rejects an Account request on a host outside the configured origins before contacting Clerk', async () => {
  const request = new Request('https://branch.example.test/api/account/profile', {
    headers: { Authorization: 'Bearer test-session' },
  });
  const response = await createAccountWorker().fetch(request, {
    ...localWorker.env,
    ACCOUNT_AUTHORIZED_ORIGINS: 'https://riichiman.com',
  });

  expect(response.status).toBe(401);
});

it('renames only the verified subject and keeps the existing Account ID and Nickname', async () => {
  clerkUsernames.set('user_rename', 'eastwind');
  clerkUsernames.set('user_other_rename', 'southwind');
  mockClerkUsernames();
  expect((await profile('user_rename', { nickname: '東風' })).status).toBe(201);
  await localWorker.env.ACCOUNTS.prepare(`
    CREATE TRIGGER prevent_account_id_change BEFORE UPDATE OF account_id ON account_profiles
    BEGIN SELECT RAISE(ABORT, 'Account ID is stable'); END
  `).run();

  const renamed = await profile('user_rename', { username: '1234-NEW_wind', subject: 'user_other_rename' }, 'PATCH');
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toEqual({ nickname: '東風', username: '1234-new_wind' });
  expect(await (await profile('user_rename')).json()).toEqual({ nickname: '東風', username: '1234-new_wind' });
  expect((await profile('user_other_rename', { nickname: '南風' })).status).toBe(201);
  expect(await (await profile('user_other_rename')).json()).toEqual({ nickname: '南風', username: 'southwind' });
});

it('returns both field errors when the Nickname is invalid and the Username is invalid or taken', async () => {
  clerkUsernames.set('user_validation', 'eastwind');
  clerkUsernames.set('user_owner', 'southwind');
  mockClerkUsernames();
  const original = { nickname: '東風', username: 'eastwind' };
  expect((await profile('user_validation', { nickname: original.nickname })).status).toBe(201);

  for (const [username, error] of [['SOUTHWIND', 'usernameTaken'], ['東.wind', 'usernameInvalid']]) {
    const rejected = await profile('user_validation', { username, nickname: '　' }, 'PATCH');
    expect(rejected.status).toBe(422);
    expect(await rejected.json()).toEqual({
      error: 'validationFailed', fieldErrors: { username: error, nickname: 'nicknameInvalid' },
    });
    expect(await (await profile('user_validation')).json()).toEqual(original);
  }
});

it('returns the accepted Username when D1 rejects the Nickname write and allows a Nickname-only retry', async () => {
  clerkUsernames.set('user_partial', 'eastwind');
  mockClerkUsernames();
  expect((await profile('user_partial', { nickname: '東風' })).status).toBe(201);
  await localWorker.env.ACCOUNTS.prepare(`
    CREATE TRIGGER fail_partial_nickname BEFORE UPDATE ON account_profiles
    WHEN NEW.clerk_user_id = 'user_partial'
    BEGIN SELECT RAISE(ABORT, 'Simulated write failure'); END
  `).run();
  try {
    const partial = await profile('user_partial', { username: 'New-Wind', nickname: '南風' }, 'PATCH');
    expect(partial.status).toBe(503);
    const confirmed = { nickname: '東風', username: 'new-wind' };
    expect(await partial.json()).toEqual({ error: 'nicknameUnavailableAfterUsernameSaved', profile: confirmed });
    expect(await (await profile('user_partial')).json()).toEqual(confirmed);
  } finally {
    await localWorker.env.ACCOUNTS.prepare('DROP TRIGGER fail_partial_nickname').run();
  }
  expect((await profile('user_partial', { nickname: '南風' }, 'PATCH')).status).toBe(200);
  expect(await (await profile('user_partial')).json()).toEqual({ nickname: '南風', username: 'new-wind' });
});

it('leaves the losing Account unchanged when concurrent case-insensitive Username claims collide', async () => {
  const claimants = ['user_first_claim', 'user_second_claim'] as const;
  clerkUsernames.set(claimants[0], 'eastwind');
  clerkUsernames.set(claimants[1], 'southwind');
  mockClerkUsernames();
  const startingProfiles = await Promise.all(claimants.map(async (token) => {
    const result = await profile(token, { nickname: token });
    expect(result.status).toBe(201);
    return result.json();
  }));
  const claims = await Promise.all(claimants.map((token, index) =>
    profile(token, { username: index === 0 ? 'New-Wind' : 'NEW-wind', nickname: '白龍' }, 'PATCH')));
  expect(claims.map(({ status }) => status).sort()).toEqual([200, 422]);
  const winner = claims.findIndex(({ status }) => status === 200);
  const loser = 1 - winner;
  expect(await claims[loser].json()).toEqual({ error: 'validationFailed', fieldErrors: { username: 'usernameTaken' } });
  expect(await (await profile(claimants[loser])).json()).toEqual(startingProfiles[loser]);
  expect(await (await profile(claimants[winner])).json()).toEqual({ nickname: '白龍', username: 'new-wind' });

  expect((await profile(claimants[winner], { username: 'another-wind' }, 'PATCH')).status).toBe(200);
  expect((await profile(claimants[loser], { username: 'new-wind' }, 'PATCH')).status).toBe(200);
  expect(await (await profile(claimants[loser])).json()).toMatchObject({ username: 'new-wind' });
});

it('creates one private profile for the verified subject and preserves it on retries', async () => {
  expect((await profile()).status).toBe(401);
  expect((await profile('creator')).status).toBe(404);
  const created = await profile('creator', { nickname: '  東風  ' });
  expect(created.status).toBe(201);
  expect(await created.json()).toEqual({ nickname: '東風', username: 'east-wind' });

  const retry = await profile('creator', { nickname: 'Ignored retry' });
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual({ nickname: '東風', username: 'east-wind' });
  expect((await profile('other')).status).toBe(404);
  expect((await profile(undefined, { nickname: 'Guest' })).status).toBe(401);

  const other = await profile('other', { subject: 'user_creator', nickname: '南風' });
  expect(other.status).toBe(201);
  expect(await other.json()).toEqual({ nickname: '南風', username: 'southwind' });
  expect(await (await profile('creator')).json()).toEqual({ nickname: '東風', username: 'east-wind' });
});

it('enforces the trimmed grapheme and UTF-8 limits at the profile endpoint', async () => {
  const nickname = '東'.repeat(30) + 'é👩‍👩‍👧‍👦';
  expect((await profile('graphemes', { nickname: '　 ' })).status).toBe(422);
  expect((await profile('graphemes', { nickname: nickname + '風' })).status).toBe(422);
  const graphemes = await profile('graphemes', { nickname: '　' + nickname + '  ' });
  expect(graphemes.status).toBe(201);
  expect(await graphemes.json()).toMatchObject({ nickname });

  const byteLimit = 'é' + '\u0301'.repeat(511);
  expect((await profile('bytes', { nickname: byteLimit + '\u0301' })).status).toBe(422);
  const bytes = await profile('bytes', { nickname: byteLimit });
  expect(bytes.status).toBe(201);
  expect(await bytes.json()).toMatchObject({ nickname: byteLimit });
});

it('updates only the signed-in caller’s Nickname and persists it across profile requests', async () => {
  expect((await profile('editor', { nickname: '西風' })).status).toBe(201);
  expect((await profile('bystander', { nickname: '北風' })).status).toBe(201);
  expect((await profile(undefined, { nickname: 'Guest' }, 'PATCH')).status).toBe(401);
  expect((await profile('new', { nickname: 'New player' }, 'PATCH')).status).toBe(404);
  expect((await profile('new')).status).toBe(404);

  const updated = await profile('editor', {
    nickname: '  白い龍  ', subject: 'user_bystander', accountId: 'someone-else',
  }, 'PATCH');
  expect(updated.status).toBe(200);
  expect(await updated.json()).toEqual({ nickname: '白い龍', username: 'west-wind' });
  expect(await (await profile('bystander')).json()).toEqual({ nickname: '北風', username: 'northwind' });

  const duplicate = await profile('bystander', { nickname: '白い龍' }, 'PATCH');
  expect(duplicate.status).toBe(200);
  expect(await duplicate.json()).toEqual({ nickname: '白い龍', username: 'northwind' });
  expect(await (await profile('editor')).json()).toEqual({ nickname: '白い龍', username: 'west-wind' });
});

it('preserves the stored Nickname on invalid updates and saves drafts at both limits', async () => {
  const token = 'update-limits';
  const initial = await profile(token, { nickname: '秋' });
  expect(initial.status).toBe(201);
  const original = await initial.json();
  const graphemes = '東'.repeat(30) + 'é👩‍👩‍👧‍👦';
  const byteLimit = 'é' + '\u0301'.repeat(511);

  for (const nickname of ['　 ', graphemes + '風', byteLimit + '\u0301']) {
    const response = await profile(token, { nickname }, 'PATCH');
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'nicknameInvalid' });
    expect(await (await profile(token)).json()).toEqual(original);
  }

  for (const nickname of [graphemes, byteLimit]) {
    const response = await profile(token, { nickname: '　' + nickname + ' ' }, 'PATCH');
    expect(response.status).toBe(200);
    expect(await (await profile(token)).json()).toEqual({ nickname, username: 'limits' });
  }
});
