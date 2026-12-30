import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const alias = { '@': path.resolve(import.meta.dirname, 'src') };

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: 'interface', include: ['src/test/**/*.test.tsx'],
          globals: true, environment: 'jsdom', setupFiles: './src/test/setup.ts',
        },
      },
      {
        resolve: { alias },
        test: {
          name: 'server', include: ['src/server/**/*.test.ts'], environment: 'node', testTimeout: 20_000,
          setupFiles: './src/server/test/setup.ts',
        },
      },
    ],
  },
});
