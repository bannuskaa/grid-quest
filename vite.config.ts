/// <reference types="vitest" />
import { defineConfig } from 'vite';

// GitHub Pages serves the site under /<repo-name>/. The deploy workflow passes
// BASE_PATH from the repository name; locally it falls back to /grid-quest/.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/grid-quest/',
  worker: { format: 'es' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
