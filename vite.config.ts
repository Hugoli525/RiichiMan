import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => {
  const isWorkersBuild = command === 'build' && process.env.WORKERS_CI === '1';
  const isProductionBuild = isWorkersBuild && process.env.WORKERS_CI_BRANCH === 'main';

  if (isProductionBuild) {
    const key = process.env.VITE_CLERK_PUBLISHABLE_KEY ?? '';
    if (!/^pk_live_[A-Za-z0-9+/]+={0,2}$/.test(key)
        || Buffer.from(key.slice('pk_live_'.length), 'base64').toString('utf8') !== 'clerk.riichiman.com$') {
      throw new Error('Set VITE_CLERK_PUBLISHABLE_KEY to the Clerk production key for clerk.riichiman.com.');
    }
  }

  return {
    plugins: [react()],
    define: isWorkersBuild ? {
      ...(!isProductionBuild && { 'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': '""' }),
      'import.meta.env.VITE_SIGNUP_TERMS_READY': JSON.stringify(
        String(isProductionBuild && process.env.VITE_SIGNUP_TERMS_READY === 'true'),
      ),
    } : undefined,
    server: {
      port: 5183,
    },
    test: {
      environment: 'jsdom',
      setupFiles: './tests/setup.ts',
    },
  };
});
