import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`.
  plugins: [tsconfigPaths()],
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts'],
    coverage: {
      // npm run test:cov, then open coverage/index.html
      include: ['src/**/*.ts'],
      exclude: ['src/generated/**', 'src/testing/**', 'src/prisma/**', 'src/main.ts', '**/*.module.ts', '**/*.spec.ts'],
      reporter: ['text', 'html'],
      // The services hold the rules, so they must stay well tested
      thresholds: {
        'src/**/*.service.ts': { lines: 90, branches: 80 },
      },
    },
  },
});
