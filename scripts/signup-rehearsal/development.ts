import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClerkClient } from '@clerk/backend';
import { origin, type Keys, type LegalSettings } from './run.ts';

export const verificationCode = '424242';

export function password() {
  return 'Test!4' + randomBytes(19).toString('hex');
}

export function development(keys: Keys) {
  const clerk = createClerkClient({ ...keys, telemetry: { disabled: true } });
  let frontend = '';
  const identities: { email: string; username: string; startedAt: number }[] = [];

  async function instance() {
    const [instance, domains] = await Promise.all([clerk.instance.get(), clerk.domains.list()]);
    const primary = domains.data.filter(domain => !domain.isSatellite);
    assert.equal(primary.length, 1);
    frontend = primary[0].frontendApiUrl;
    return { environmentType: instance.environmentType, frontend };
  }

  async function readSettings(): Promise<LegalSettings> {
    const options = { headers: { Origin: origin }, redirect: 'error', signal: AbortSignal.timeout(15000) } as const;
    const browser = await fetch(frontend + '/v1/dev_browser', { ...options, method: 'POST' });
    assert.ok(browser.ok);
    const { token } = await browser.json();
    assert.ok(typeof token === 'string' && token);
    const environment = new URL('/v1/environment', frontend);
    environment.searchParams.set('__dev_session', token);
    const response = await fetch(environment, options);
    assert.ok(response.ok);
    const { user_settings, display_config } = await response.json();
    const enabled = user_settings?.sign_up?.legal_consent_enabled;
    const terms = display_config?.terms_url;
    const privacy = display_config?.privacy_policy_url;
    assert.equal(typeof enabled, 'boolean');
    assert.ok(terms === null || typeof terms === 'string');
    assert.ok(privacy === null || typeof privacy === 'string');
    return { enabled, terms, privacy };
  }

  async function users(email: string) {
    return (await clerk.users.getUserList({ emailAddress: [email], limit: 2 })).data;
  }

  async function newAccount() {
    const username = 'termstest-' + randomBytes(6).toString('hex');
    const email = username + '+clerk_test@example.com';
    assert.equal((await users(email)).length, 0);
    identities.push({ email, username, startedAt: Date.now() });
    console.log('Disposable Username', username);
    return { email, username, password: password() };
  }

  async function removeUsers() {
    let failed = false;
    for (const { email, username, startedAt } of identities) {
      try {
        const matches = await users(email);
        assert.ok(matches.length <= 1);
        if (matches.length) {
          const user = matches[0];
          assert.equal(user.username, username);
          assert.equal(user.emailAddresses.length, 1);
          assert.equal(user.emailAddresses[0].emailAddress, email);
          assert.ok(user.createdAt >= startedAt - 120000);
          await clerk.users.deleteUser(user.id);
          assert.equal((await users(email)).length, 0);
        }
      } catch {
        failed = true;
        console.error('Could not verify removal for', username);
      }
    }
    if (failed) throw new Error('Incomplete user cleanup');
    console.log('Verified absence of all disposable users.');
  }

  return { instance, readSettings, newAccount, removeUsers, clerk, frontend: () => frontend };
}

export type Development = ReturnType<typeof development>;
export type Account = Awaited<ReturnType<Development['newAccount']>>;
