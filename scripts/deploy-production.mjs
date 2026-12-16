import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.WORKERS_CI !== '1' || process.env.WORKERS_CI_BRANCH !== 'main') {
  throw new Error('Run the production deploy command in Cloudflare Workers Builds on main.');
}

const { CLERK_SECRET_KEY: clerkSecret, ...wranglerEnv } = process.env;
delete wranglerEnv.CLERK_PUBLISHABLE_KEY;
const publishableKey = process.env.VITE_CLERK_PUBLISHABLE_KEY;
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
const args = ['deploy', ...process.argv.slice(2)];
let secretsDirectory;
let secretsFile;

try {
  if (clerkSecret) {
    if (!clerkSecret.startsWith('sk_live_') || !publishableKey?.startsWith('pk_live_')) {
      throw new Error('Use matching Clerk Production keys in the Cloudflare Production build settings.');
    }

    secretsDirectory = mkdtempSync(join(tmpdir(), 'riichiman-worker-'));
    secretsFile = join(secretsDirectory, 'secrets.json');
    writeFileSync(secretsFile, JSON.stringify({
      CLERK_PUBLISHABLE_KEY: publishableKey,
      CLERK_SECRET_KEY: clerkSecret,
    }), { mode: 0o600 });
    args.push('--secrets-file', secretsFile);
  }

  const deployment = spawnSync(process.execPath, [wrangler, ...args], {
    env: wranglerEnv,
    stdio: 'inherit',
  });
  if (deployment.error) throw deployment.error;
  process.exitCode = deployment.status ?? 1;
} finally {
  if (secretsFile) rmSync(secretsFile, { force: true });
  if (secretsDirectory) rmdirSync(secretsDirectory);
}
