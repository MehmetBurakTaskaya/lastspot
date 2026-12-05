import { defineConfig } from 'vitest/config';

// The Pages workflow passes the repository's base path; a relative base keeps local previews
// working from any folder.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  // The checks against the paper run a few hundred thousand cars each.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
