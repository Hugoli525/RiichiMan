// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { createAccountWorker, type AccountWorkerEnv } from '../src/features/accounts/account-worker';

it('resumes a failed profile write and returns the completed profile on repeated requests', async () => {
  const local = await getPlatformProxy<AccountWorkerEnv>({
    configPath: 'wrangler.accounts-dev.jsonc', persist: false, remoteBindings: false, envFiles: [],
  });
  const worker = createAccountWorker(async (request) => {
    switch (request.headers.get('Authorization')) {
      case 'Bearer creator': return { subject: 'user_incomplete', username: 'east-wind' };
      case 'Bearer other': return { subject: 'user_other', username: 'south-wind' };
      default: return null;
    }
  });

  function profile(token: string, nickname?: string) {
    return worker.fetch(new Request('https://example.test/api/account/profile', {
      method: nickname === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: nickname === undefined ? undefined : JSON.stringify({ nickname }),
    }), local.env);
  }

  try {
    expect((await profile('creator', 'East-WIND')).status).toBe(503);
    const migration = await readFile(new URL('../migrations/0001_account_profiles.sql', import.meta.url), 'utf8');
    await local.env.ACCOUNTS.prepare(migration).run();
    expect((await profile('creator')).status).toBe(404);

    const attempts = await Promise.all([
      profile('creator', 'East-WIND'),
      profile('creator', 'East-WIND'),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([200, 201]);

    const retry = await profile('creator', 'Unconfirmed change');
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ nickname: 'East-WIND', username: 'east-wind' });
    expect(await (await profile('creator')).json()).toEqual({ nickname: 'East-WIND', username: 'east-wind' });
    expect((await profile('other')).status).toBe(404);
  } finally {
    await local.dispose();
  }
});

