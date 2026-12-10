import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works under any hosting path (e.g. GitHub Pages /<repo>/).
  base: './',
  server: {
    host: true,
    port: 5173
  },
  test: {
    environment: 'node'
  }
});
