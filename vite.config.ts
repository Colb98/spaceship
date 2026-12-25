import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

// The production build is one self-contained dist/index.html: JS, CSS and every
// imported asset are inlined. Assets must therefore be imported from code
// (`import url from '@assets/models/foo.glb?url'`), never fetched by a string path.
export default defineConfig({
  publicDir: false,
  resolve: {
    tsconfigPaths: true, // the @/ and @assets/ aliases are defined once, in tsconfig.json
  },
  assetsInclude: ['**/*.glb', '**/*.gltf', '**/*.env', '**/*.ktx2', '**/*.basis'],
  server: {
    host: true, // reachable from phones on the same network
    port: 5173,
    watch: { ignored: ['**/.claude/worktrees/**', '**/.shots/**'] },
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
  plugins: [viteSingleFile()],
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
});
