import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = process.env.BRICK_SERVER_URL || 'http://localhost:8787';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    entries: ['index.html'],
  },
  resolve: {
    alias: {
      '@brick/spec': resolve(__dirname, '../../packages/spec/src/index.ts'),
      '@brick/bricks/catalog': resolve(__dirname, '../../packages/bricks/src/catalog.ts'),
      '@brick/bricks/ui': resolve(__dirname, '../../packages/bricks/src/ui/index.ts'),
      '@brick/bricks': resolve(__dirname, '../../packages/bricks/src/index.tsx'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/p/': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/s/': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
