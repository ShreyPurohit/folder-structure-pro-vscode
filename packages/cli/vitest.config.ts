import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['test/**/*.test.ts'],
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // Below the values measured on Windows: some tests only run on one system.
            thresholds: { lines: 78, statements: 78, functions: 75, branches: 72 },
        },
    },
});
