import { defineConfig } from 'vite';

// Bundles the server and the workspace packages it uses into dist/main.js for Docker.
// ws and better-sqlite3 stay as installed packages (better-sqlite3 has a native part).
export default defineConfig({
  build: {
    ssr: 'src/main.ts',
    outDir: 'dist',
    target: 'node22',
    emptyOutDir: true,
    rolldownOptions: { external: ['ws', 'better-sqlite3'] },
  },
});
