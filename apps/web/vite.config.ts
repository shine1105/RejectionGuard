import { copyFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { stageLocalAssets } from './local-assets';

const localRuntime: Plugin = {
  name: 'rejectionguard-local-runtime',
  apply: 'build',
  writeBundle({ dir }) {
    if (!dir)
      throw new Error('Local runtime assets require a build directory.');
    stageLocalAssets(pathToFileURL(resolve(dir, 'local-runtime') + sep));
    copyFileSync(
      new URL('./public/alerts-sw.js', import.meta.url),
      resolve(dir, 'alerts-sw.js'),
    );
  },
};

export default defineConfig(({ command, isPreview }) => {
  if (command === 'serve' && !isPreview) stageLocalAssets();
  return {
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [tailwindcss(), localRuntime],
    esbuild: { jsx: 'automatic' },
    build: { copyPublicDir: false },
    server: { proxy: { '/api': 'http://127.0.0.1:3000' } },
    preview: { proxy: { '/api': 'http://127.0.0.1:3000' } },
  };
});
