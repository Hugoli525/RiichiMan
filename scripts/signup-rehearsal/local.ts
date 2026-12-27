import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { build as bundle } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'vite';
import { unstable_readConfig } from 'wrangler';
import type { PublishedPolicies } from '../../src/features/policies/policy-publication.ts';
import { privacyPolicy } from '../../src/features/policies/privacy-policy.ts';
import { termsOfService } from '../../src/features/policies/terms-of-service.ts';
import { origin, type Keys } from './run.ts';

export const catalog = { terms: termsOfService, privacy: privacyPolicy };
export const versionB = 'rehearsal-next';
export const readiness = origin + '/api/account/signup-terms';

export function localApp(keys: Keys) {
  const config = unstable_readConfig({ config: 'wrangler.accounts-dev.jsonc' });
  const address = new URL(origin);
  assert.equal(config.vars.ACCOUNT_AUTHORIZED_ORIGINS, origin);
  let directory: string | undefined;
  let worker: Miniflare | undefined;

  async function publish(policies: PublishedPolicies, gate: 'off' | 'future' | 'ready') {
    if (!directory) {
      await mkdir('.vite', { recursive: true });
      directory = await mkdtemp('.vite/signup-rehearsal-');
    }
    const assets = join(directory, 'assets');
    const catalog = JSON.stringify(policies);
    // Both builds use the same temporary catalog. The open browser keeps its original JS.
    await build({
      configFile: false,
      envFile: false,
      logLevel: 'silent',
      build: { outDir: assets, emptyOutDir: true },
      define: {
        'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': JSON.stringify(keys.publishableKey),
        'import.meta.env.VITE_SIGNUP_TERMS_READY': JSON.stringify(String(gate !== 'off')),
      },
      plugins: [react(), {
        name: 'rehearsal-policies',
        enforce: 'pre',
        resolveId(id) {
          if (id.endsWith('/policy-publication')) return '\0rehearsal-policies';
        },
        load(id) {
          if (id === '\0rehearsal-policies') {
            return "export * from '/src/features/policies/policy-publication.ts';" +
              'export const publishedPolicies = ' + catalog;
          }
        },
      }],
    });
    const result = await bundle({
      stdin: {
        resolveDir: process.cwd(),
        contents: "import { createAccountWorker } from './src/features/accounts/account-worker';" +
          'export default createAccountWorker(undefined, ' + catalog + ');',
      },
      bundle: true,
      format: 'esm',
      conditions: ['workerd', 'worker', 'browser'],
      write: false,
    });
    const options = convertV4MiniflareOptions({
      host: address.hostname,
      port: Number(address.port),
      logRequests: false,
      modules: true,
      script: result.outputFiles[0].text,
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      cf: false,
      resourcePersistencePath: join(directory, 'state'),
      d1Databases: { ACCOUNTS: 'signup-rehearsal' },
      assets: {
        directory: assets,
        routerConfig: { has_user_worker: true },
        run_worker_first: ['/api/account/*'],
      },
      bindings: {
        ACCOUNT_AUTHORIZED_ORIGINS: origin,
        ACCOUNT_SIGNUP_TERMS_READY: String(gate !== 'off'),
        ACCOUNT_TERMS_CUTOVER_AT: gate === 'future' ? '2099-01-01T00:00:00Z' : '2026-01-01T00:00:00Z',
        CLERK_PUBLISHABLE_KEY: keys.publishableKey,
        CLERK_SECRET_KEY: keys.secretKey,
      },
    });
    if (worker) {
      await worker.setOptions(options);
    } else {
      worker = new Miniflare(options);
      assert.equal((await worker.ready).origin, origin);
      const db = await worker.getD1Database('ACCOUNTS');
      for (const file of (await readdir('migrations')).filter(name => name.endsWith('.sql')).sort()) {
        const sql = await readFile(join('migrations', file), 'utf8');
        await db.batch(sql.split(';').filter(statement => statement.trim()).map(statement => db.prepare(statement)));
      }
    }
  }

  return {
    publish,
    async start() {
      await publish(catalog, 'off');
      const response = await fetch(readiness, { redirect: 'error' });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { termsVersion: null });
    },
    async database() {
      return worker!.getD1Database('ACCOUNTS');
    },
    async stop() {
      await worker?.dispose();
      if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    },
  };
}
