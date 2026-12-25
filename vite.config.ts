import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

import { PACKED_SUFFIX, packedFile, packedUrl } from './src/view/modelPacking';

// There are two builds of the same game, and both need every asset to be imported from code
// (`import url from '@assets/models/foo.glb?url'`), never fetched by a string path:
//   npm run build       one self-contained dist/index.html with everything in it
//   npm run build:web   dist/web/, a folder for a web server: each mission loads what it needs
const root = new URL('.', import.meta.url).pathname;

/** Models are packed to a third of their size. The dev server serves the plain files. */
const packModels = (isWeb: boolean): Plugin => ({
  name: 'pack-models',
  apply: 'build',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('.glb?url')) return null;
    const path = id.replace('?url', '');
    const glb = await this.fs.readFile(path);
    if (isWeb) {
      const name = path.replace(/^.*\/|\.glb$/g, '') + PACKED_SUFFIX;
      const file = this.emitFile({ type: 'asset', name, source: await packedFile(glb) });
      return `export default import.meta.ROLLUP_FILE_URL_${file}`;
    }
    return `export default ${JSON.stringify(await packedUrl(glb))}`;
  },
});

export default defineConfig(({ mode }) => ({
  // Relative, so that the web build works in any folder of a server.
  base: './',
  publicDir: false,
  resolve: {
    tsconfigPaths: true, // the @/ and @assets/ aliases are defined once, in tsconfig.json
  },
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.env', '**/*.ktx2', '**/*.basis'],
  server: {
    host: true, // reachable from phones on the same network
    port: 5173,
    // Only the worktrees below this folder: a server inside a worktree must see its own files.
    watch: {
      ignored: [`${root}.claude/worktrees/**`, `${root}.shots/**`, `${root}.trailer/**`],
    },
    strictPort: false, // agents run several dev servers side by side
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: mode === 'web' ? 'dist/web' : 'dist',
    emptyOutDir: mode === 'web', // keep earlier dated reports in dist/
    chunkSizeWarningLimit: 8192,
  },
  plugins: mode === 'web' ? [packModels(true)] : [packModels(false), viteSingleFile()],
  test: { include: ['src/**/*.test.ts'], environment: 'node', testTimeout: 20_000 },
}));
