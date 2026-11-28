import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Dedicated standalone C-end campaign runtime build:
 * Produces a lightweight, zero-editor runtime shell (`dist-runtime/`)
 * reused by the Site Assembler for sub-second one-click publishing.
 */
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@brick/spec': resolve(__dirname, '../../packages/spec/src/index.ts'),
      '@brick/bricks/catalog': resolve(__dirname, '../../packages/bricks/src/catalog.ts'),
      '@brick/bricks/ui': resolve(__dirname, '../../packages/bricks/src/ui/index.ts'),
      '@brick/bricks': resolve(__dirname, '../../packages/bricks/src/index.tsx'),
    },
  },
  publicDir: false,
  build: {
    outDir: resolve(__dirname, 'dist-runtime'),
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, 'runtime.html'),
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
