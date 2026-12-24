import { benchmark } from './src/metrics';
import { copyFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { stageLocalAssets } from './local-assets';

function measured() {
  const root = new URL('../../evidence/benchmarks/', import.meta.url);
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((f) => f.isFile() && f.name.endsWith('.json'))
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((f) => {
      try {
        const result = benchmark(
          JSON.parse(
            readFileSync(resolve(fileURLToPath(root), f.name), 'utf8'),
          ),
        );
        return result ? [result] : [];
      } catch {
        return [];
      }
    });
}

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
  const api =
    'http://' +
    (process.env.HOST || '127.0.0.1') +
    ':' +
    (process.env.PORT || '3000');
  return {
    define: { __BENCHMARKS__: JSON.stringify(measured()) },
    root: fileURLToPath(new URL('.', import.meta.url)),
    plugins: [tailwindcss(), localRuntime],
    esbuild: { jsx: 'automatic' },
    build: { copyPublicDir: false },
    server: { proxy: { '/api': api } },
    preview: { proxy: { '/api': api } },
  };
});
