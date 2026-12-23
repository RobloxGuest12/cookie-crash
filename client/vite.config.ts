import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url)); // client/
const repoRoot = path.resolve(here, '..');

export default defineConfig({
  root: path.join(here, 'src'),
  base: './',
  build: {
    outDir: path.join(repoRoot, 'dist'),
    emptyOutDir: true,
    target: 'es2020',
  },
  server: {
    proxy: {
      // forward the dev websocket + health endpoint to the node server
      '/ws': { target: 'ws://localhost:3001', ws: true },
      '/health': 'http://localhost:3001',
    },
  },
});
