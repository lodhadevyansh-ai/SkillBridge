import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    globalSetup: './tests/globalSetup.js',
    include: ['tests/**/*.test.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: [
        'src/controllers/**/*.js',
        'src/services/**/*.js',
        'src/middleware/**/*.js',
        'src/utils/**/*.js',
        'src/config/jwt.js',
        'src/config/swagger.js',
      ],
      exclude: [
        'tests/**',
        'test_*.js',
        'src/scripts/**',
        'src/templates/**',
        'src/services/cloudinaryService.js',
      ],
      thresholds: {
        lines: 75,
        statements: 75,
      },
    },
  },
})
