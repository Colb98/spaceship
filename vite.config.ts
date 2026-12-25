import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

import { packedUrl } from './src/view/modelPacking';

// The production build is one self-contained dist/index.html: JS, CSS and every
// imported asset are inlined. Assets must therefore be imported from code
// (`import url from '@assets/models/foo.glb?url'`), never fetched by a string path.
const root = new URL('.', import.meta.url).pathname;

/** Models go into the page packed: a third of the size. The dev server serves the plain files. */
const packModels = (): Plugin => ({
  name: 'pack-models',
  apply: 'build',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('.glb?url')) return null;
    const glb = await this.fs.readFile(id.replace('?url', ''));
    return `export default ${JSON.stringify(await packedUrl(glb))}`;
  },
});

export default defineConfig({
  publicDir: false,
  resolve: {
    tsconfigPaths: true, // the @/ and @assets/ aliases are defined once, in tsconfig.json
  },
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.env', '**/*.ktx2', '**/*.basis'],
  server: {
    host: true, // reachable from phones on the same network
    port: 5173,
    // Only the worktrees below this folder: a server inside a worktree must see its own files.
    watch: { ignored: [`${root}.claude/worktrees/**`, `${root}.shots/**`] },
    strictPort: false, // agents run several dev servers side by side
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: false, // keep earlier dated reports in dist/
    chunkSizeWarningLimit: 8192,
  },
  plugins: [packModels(), viteSingleFile()],
  test: { include: ['src/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
});
