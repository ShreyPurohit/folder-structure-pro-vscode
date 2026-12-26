import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        environment: 'node',
        include: ['test/**/*.test.ts'],
        coverage: {
            provider: 'v8',
            include: ['src/**/*.ts'],
            // A little below the measured values, so coverage cannot slip unnoticed.
            thresholds: { lines: 90, statements: 90, functions: 95, branches: 88 },
        },
    },
});
