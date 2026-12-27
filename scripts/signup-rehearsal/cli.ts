import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { parseEnv } from 'node:util';
import { browsers, checkReaders } from './browser.ts';
import { development } from './development.ts';
import { localApp } from './local.ts';
import { runRehearsal, type LegalSettings } from './run.ts';
import { scenarios } from './scenarios.ts';

async function main() {
  const env = parseEnv(await readFile('.env.clerk.local', 'utf8'));
  assert.ok(env.CLERK_PUBLISHABLE_KEY && env.CLERK_SECRET_KEY);
  const keys = { publishableKey: env.CLERK_PUBLISHABLE_KEY, secretKey: env.CLERK_SECRET_KEY };
  const dev = development(keys);
  const local = localApp(keys);
  const pages = browsers(dev);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const interrupt = new AbortController();
  const cancel = () => interrupt.abort();
  terminal.on('SIGINT', cancel);
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  let confirmed = false;

  async function changeSettings(settings: LegalSettings, original: LegalSettings, restoring: boolean) {
    const host = new URL(dev.frontend()).hostname;
    const options = restoring ? {} : { signal: interrupt.signal };
    if (!confirmed && restoring) return;
    if (!confirmed) {
      console.log('In the Clerk Dashboard, open Development → Legal and record the original consent flag and both URLs.');
      console.log('Check the Frontend API hostname under Domains before changing anything.');
      const answer = await terminal.question('Enter the Development hostname to confirm the target. ', options);
      assert.equal(answer.trim(), host);
      const recorded = await terminal.question(
        'Type yes if you recorded all three settings and can restore them in this Development instance. ', options,
      );
      assert.equal(recorded.trim(), 'yes');
      confirmed = true;
    }
    console.log('Clerk Development Legal settings for', host);
    if (restoring) {
      console.log('Restore the original settings you recorded.');
    } else if (settings.enabled) {
      console.log('Set the Terms URL to', settings.terms);
      console.log('Set the Privacy URL to', settings.privacy);
    }
    if (restoring || !settings.enabled) {
      console.log(original.terms === null ? 'Clear the Terms URL.' : 'Use the original Terms URL.');
      console.log(original.privacy === null ? 'Clear the Privacy URL.' : 'Use the original Privacy URL.');
    }
    console.log((settings.enabled ? 'Enable' : 'Disable') + ' Require express consent to legal documents.');
    await terminal.question('Save the settings, then press Enter to verify them. ', options);
  }

  try {
    const success = await runRehearsal(keys, {
      ...dev,
      report: console.log,
      async start() {
        assert.ok(process.stdin.isTTY && process.stdout.isTTY);
        console.log('Verifying the loopback Worker and both policy readers for', dev.frontend());
        await local.start();
        await pages.start();
        await checkReaders(pages.open);
        interrupt.signal.throwIfAborted();
      },
      changeSettings,
      async exercise(enableConsent) {
        await scenarios(dev, local, pages)(enableConsent);
        interrupt.signal.throwIfAborted();
      },
      async stop() {
        const [browser, worker] = await Promise.allSettled([pages.stop(), local.stop()]);
        if (browser.status === 'rejected') console.error('Cleanup failed to close Chromium.');
        if (worker.status === 'rejected') console.error('Cleanup failed to stop the local Worker or remove its state.');
        assert.equal(browser.status, 'fulfilled');
        assert.equal(worker.status, 'fulfilled');
      },
    });
    if (success && !interrupt.signal.aborted) console.log('Sign-up rehearsal passed and cleanup verified.');
    else process.exitCode = 1;
  } finally {
    terminal.close();
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}

main().catch(() => {
  console.error('Could not start the rehearsal. Check .env.clerk.local and the documented prerequisites.');
  process.exitCode = 1;
});
