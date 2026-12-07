import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { alphaTab } from '@coderline/alphatab-vite';
import { alphaTabReverbPatch } from './vite/alphatabPatch';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
// Les dépendances sont remontées à la racine du monorepo (npm workspaces).
const alphaTabDist = dirname(require.resolve('@coderline/alphatab'));
const pkg = (name: string) => resolve(here, `../../packages/${name}/src/index.ts`);

// https://v2.tauri.app/start/frontend/vite/
const host = process.env.TAURI_DEV_HOST;

const appVersion = (require('./package.json') as { version: string }).version;

export default defineConfig({
  // Numéro de version affiché dans l'app (À propos, diagnostic), pris dans package.json.
  define: { __APP_VERSION__: JSON.stringify(appVersion) },
  // Chemins relatifs : le même build sert à Tauri et à l'aperçu en ligne.
  base: './',
  plugins: [alphaTabReverbPatch(), react(), alphaTab({ alphaTabSourceDir: alphaTabDist })],
  resolve: {
    alias: {
      '@guitar-lab/core': pkg('core'),
      '@guitar-lab/alphatab-bridge': pkg('alphatab-bridge'),
      '@guitar-lab/features': pkg('features'),
      '@guitar-lab/collab': pkg('collab'),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'es2022',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    chunkSizeWarningLimit: 3000,
  },
});
