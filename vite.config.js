import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('recharts') || id.includes('d3-') || id.includes('victory-vendor')) {
              return 'vendor-charts'
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons'
            }
            if (id.includes('react-router-dom') || id.includes('react-router') || id.includes('@remix-run')) {
              return 'vendor-router'
            }
            if (id.includes('react') || id.includes('react-dom') || id.includes('scheduler')) {
              return 'vendor-react'
            }
            if (id.includes('axios')) {
              return 'vendor-axios'
            }
          }
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/tests/setup.js',
    include: ['src/tests/**/*.{test,spec}.{js,jsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      include: [
        'src/services/apiClient.js',
        'src/context/**/*.{js,jsx}',
        'src/routes/**/*.{js,jsx}',
        'src/hooks/**/*.{js,jsx}',
        'src/constants/**/*.{js,jsx}',
        'src/pages/public/ForgotPasswordPage.jsx',
        'src/pages/public/ResetPasswordPage.jsx',
        'src/pages/public/VerifyEmailPage.jsx',
        'src/pages/public/LoginPage.jsx',
        'src/pages/public/RegisterPage.jsx',
      ],
      exclude: [
        'src/tests/**',
        'src/main.jsx',
        '**/*.config.*',
      ],
      thresholds: {
        lines: 70,
      },
    },
  },
})
