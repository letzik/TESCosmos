import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base: the build works from any sub-path (GitHub Pages serves it under /TESCosmos/).
  base: './',
  server: { host: true },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
