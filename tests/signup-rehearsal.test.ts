// @vitest-environment node
import { expect, it } from 'vitest';
import { runRehearsal, type LegalSettings } from '../scripts/signup-rehearsal/run.ts';

const keys = {
  publishableKey: 'pk_test_' + btoa('example.clerk.accounts.dev$'),
  secretKey: 'sk_test_disposable',
};

it.each([
  ['a production publishable key', { ...keys, publishableKey: 'pk_live_' + btoa('clerk.riichiman.com$') }],
  ['a production secret key', { ...keys, secretKey: 'sk_live_disposable' }],
  ['a mismatched Development instance', keys],
] as const)('refuses %s before starting services or changing legal settings', async (_, config) => {
  const events: string[] = [];
  const result = await runRehearsal(config, {
    async instance() {
      if (config !== keys) events.push('network');
      return { environmentType: 'development', frontend: 'https://other.clerk.accounts.dev' };
    },
    async readSettings() { throw new Error('Unexpected settings read'); },
    async start() { events.push('start'); },
    async changeSettings() { events.push('change'); },
    async exercise() { events.push('exercise'); },
    async removeUsers() { events.push('remove'); },
    async stop() { events.push('stop'); },
    report: message => events.push(message),
  });
  expect(result).toBe(false);
  expect(events).toEqual(['Failed to verify Clerk Development instance.']);
});

it('rereads the original settings and attempts every cleanup after a failed sign-up and failed restore', async () => {
  const events: string[] = [];
  const original = { enabled: false, terms: null, privacy: null };
  let current: LegalSettings = original;
  const result = await runRehearsal(keys, {
    async instance() {
      return { environmentType: 'development', frontend: 'https://example.clerk.accounts.dev' };
    },
    async readSettings() {
      events.push('read');
      return current;
    },
    async start() { events.push('start'); },
    async changeSettings(settings) {
      if (!settings.enabled) {
        events.push('restore');
        expect(settings).toEqual(original);
        throw new Error('secret');
      }
      events.push('enable');
      current = settings;
    },
    async exercise(enableConsent) {
      await enableConsent();
      throw new Error('secret');
    },
    async removeUsers() {
      events.push('remove');
      throw new Error('secret');
    },
    async stop() { events.push('stop'); },
    report: message => events.push(message),
  });
  expect(result).toBe(false);
  expect(events).toEqual([
    'read', 'start', 'enable', 'read', 'Failed to run sign-up checks.',
    'restore', 'Cleanup failed to restore Development settings.',
    'read', 'Cleanup failed to verify Development settings.',
    'remove', 'Cleanup failed to remove disposable users.', 'stop',
  ]);
});

it('restores the original URLs and consent after an interrupted settings update', async () => {
  const original = { enabled: false, terms: 'https://example.org/terms', privacy: null };
  let current: LegalSettings = original;
  const events: string[] = [];
  const result = await runRehearsal(keys, {
    async instance() {
      return { environmentType: 'development', frontend: 'https://example.clerk.accounts.dev' };
    },
    async readSettings() {
      events.push('read');
      return current;
    },
    async start() { events.push('start'); },
    async changeSettings(settings, _, restoring) {
      current = settings;
      if (!restoring) throw new Error('Interrupted after save');
      events.push('restore');
    },
    async exercise(enableConsent) { await enableConsent(); },
    async removeUsers() { events.push('remove'); },
    async stop() { events.push('stop'); },
    report() {},
  });
  expect(result).toBe(false);
  expect(current).toEqual(original);
  expect(events).toEqual(['read', 'start', 'restore', 'read', 'remove', 'stop']);
});

it('verifies the settings again when loopback startup fails before the first change', async () => {
  const events: string[] = [];
  const result = await runRehearsal(keys, {
    async instance() {
      return { environmentType: 'development', frontend: 'https://example.clerk.accounts.dev' };
    },
    async readSettings() {
      events.push('read');
      return { enabled: false, terms: null, privacy: null };
    },
    async start() { throw new Error('Port unavailable'); },
    async changeSettings() { events.push('change'); },
    async exercise() { events.push('exercise'); },
    async removeUsers() { events.push('remove'); },
    async stop() { events.push('stop'); },
    report() {},
  });
  expect(result).toBe(false);
  expect(events).toEqual(['read', 'read', 'remove', 'stop']);
});
