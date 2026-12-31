import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsDir: 'assets',
  },
  test: {
    include: ['tests/sim/**/*.test.ts', 'tests/bots/**/*.test.ts'],
    environment: 'node',
  },
});
