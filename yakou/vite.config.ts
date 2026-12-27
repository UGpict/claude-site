import { defineConfig } from 'vitest/config';

// Base path is configurable: YAKOU_BASE=/somewhere/ npm run build
const base = process.env.YAKOU_BASE ?? '/portfolio/yakou/';

export default defineConfig({
  base,
  build: {
    outDir: '../public/portfolio/yakou',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  test: {
    include: ['tests/**/*.test.ts', 'measure/**/*.test.ts'],
  },
});
