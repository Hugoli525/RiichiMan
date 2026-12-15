// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { getPlatformProxy } from 'wrangler';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAccountWorker, type AccountWorkerEnv } from '../src/features/accounts/account-worker';

let localWorker: Awaited<ReturnType<typeof getPlatformProxy<AccountWorkerEnv>>>;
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
    default: return null;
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

function profile(token?: string, body?: Record<string, string>, method = body ? 'POST' : 'GET') {
  const headers = new Headers();
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (body) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request('https://example.test/api/account/profile', {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  }), localWorker.env);
}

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
    nickname: '  白い龍  ', subject: 'user_bystander', accountId: 'someone-else', username: 'ignored',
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
