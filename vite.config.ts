/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig(({ command, isPreview }) => ({
  // The built app lives at https://starray500.github.io/ai-humanizer/,
  // so every file path in the build (and in `npm run preview`) starts with that folder.
  // The local dev server (`npm run dev`) serves from the root instead.
  base: command === 'build' || isPreview ? '/ai-humanizer/' : '/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true, // readable stack traces if something breaks in production
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
    restoreMocks: true,
  },
}));
