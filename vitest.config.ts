import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@brick/spec': resolve(__dirname, 'packages/spec/src/index.ts'),
      '@brick/compiler': resolve(__dirname, 'packages/compiler/src/index.ts'),
      '@brick/bricks/catalog': resolve(__dirname, 'packages/bricks/src/catalog.ts'),
      '@brick/bricks': resolve(__dirname, 'packages/bricks/src/index.tsx'),
    },
  },
  test: {
    environment: 'node',
    include: ['packages/**/*.test.{ts,tsx}', 'apps/**/*.test.{ts,tsx}', 'scripts/**/*.test.{ts,tsx,mjs}'],
  },
});
