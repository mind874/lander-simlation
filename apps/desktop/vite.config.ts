import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sharedPath = path.resolve(__dirname, '..', '..', 'shared');
const rootPath = path.resolve(__dirname, '..', '..');
const devPort = Number(process.env.VITE_PORT ?? 5173);

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  server: {
    port: devPort,
    strictPort: true,
    fs: {
      allow: [__dirname, sharedPath, rootPath]
    }
  },
  resolve: {
    alias: {
      '@shared': sharedPath
    }
  },
  base: './',
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true
  }
});
