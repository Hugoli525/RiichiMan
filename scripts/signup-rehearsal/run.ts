import assert from 'node:assert/strict';

export const origin = 'http://127.0.0.1:8794';

export interface Keys {
  publishableKey: string;
  secretKey: string;
}

export interface LegalSettings {
  enabled: boolean;
  terms: string | null;
  privacy: string | null;
}

export interface Rehearsal {
  instance(): Promise<{ environmentType: string; frontend: string }>;
  readSettings(): Promise<LegalSettings>;
  start(): Promise<void>;
  changeSettings(settings: LegalSettings, original: LegalSettings, restoring: boolean): Promise<void>;
  exercise(enableConsent: () => Promise<void>): Promise<void>;
  removeUsers(): Promise<void>;
  stop(): Promise<void>;
  report(message: string): void;
}

export async function runRehearsal(keys: Keys, run: Rehearsal) {
  let stage = 'verify Clerk Development instance';
  let started = false;
  let success = false;
  let original: LegalSettings | undefined;
  let changed = false;

  async function change(settings: LegalSettings) {
    changed = true;
    await run.changeSettings(settings, original!, false);
    assert.deepEqual(await run.readSettings(), settings);
  }

  async function cleanup(label: string, action: () => Promise<void>) {
    try {
      await action();
    } catch {
      run.report('Cleanup failed to ' + label + '.');
      success = false;
    }
  }

  try {
    assert.match(keys.secretKey, /^sk_test_\S+$/);
    assert.match(keys.publishableKey, /^pk_test_[A-Za-z0-9+/]+={0,2}$/);
    const host = atob(keys.publishableKey.slice(8));
    assert.match(host, /^[a-z0-9-]+\.clerk\.accounts\.dev\$$/);
    const instance = await run.instance();
    assert.equal(instance.environmentType, 'development');
    assert.equal(instance.frontend, 'https://' + host.slice(0, -1));

    stage = 'read original legal settings';
    original = await run.readSettings();
    stage = 'start and verify loopback services';
    started = true;
    await run.start();
    stage = 'run sign-up checks';
    if (original.enabled) await change({ ...original, enabled: false });
    await run.exercise(() => change({
      enabled: true,
      terms: origin + '/?policy=terms',
      privacy: origin + '/?policy=privacy',
    }));
    success = true;
  } catch {
    run.report('Failed to ' + stage + '.');
  } finally {
    if (original) {
      const settings = original;
      if (changed) await cleanup('restore Development settings', () => run.changeSettings(settings, settings, true));
      await cleanup('verify Development settings', async () => {
        assert.deepEqual(await run.readSettings(), settings);
        run.report('Verified the original Development settings.');
      });
    }
    if (started) {
      await cleanup('remove disposable users', run.removeUsers);
      await cleanup('stop local services', run.stop);
    }
  }
  return success;
}
