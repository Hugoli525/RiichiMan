import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command }) => {
  const isWorkersBuild = command === 'build' && process.env.WORKERS_CI === '1';
  const isProductionBuild = isWorkersBuild && process.env.WORKERS_CI_BRANCH === 'main';

  if (isProductionBuild && !process.env.VITE_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_')) {
    throw new Error('Set VITE_CLERK_PUBLISHABLE_KEY to a Clerk production publishable key in Workers Builds.');
  }

  return {
    plugins: [react()],
    define: isWorkersBuild && !isProductionBuild
      ? { 'import.meta.env.VITE_CLERK_PUBLISHABLE_KEY': '""' }
      : undefined,
    server: {
      port: 5183,
    },
    test: {
      environment: 'jsdom',
      setupFiles: './tests/setup.ts',
    },
  };
});
