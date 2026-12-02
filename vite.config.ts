import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  base: './',
  build: { outDir: 'dist', target: 'es2020' },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 120000,
  },
});
