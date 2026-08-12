import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the app from https://<user>.github.io/<repo>/, so the
// bundle must be built with a matching base path. Override with VITE_BASE_PATH
// if the repository is renamed or the app moves to a custom domain ('/').
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    base: env.VITE_BASE_PATH || '/extension-budget-app/',
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          // Recharts is most of the weight; keeping it separate lets the shell
          // and the data load while the charts arrive.
          manualChunks: { charts: ['recharts'] },
        },
      },
    },
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts'],
    },
  };
});
