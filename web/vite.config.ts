import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Served from https://<user>.github.io/ncaa_dynasty/, so assets live under that path.
export default defineConfig({
  base: '/ncaa_dynasty/',
  plugins: [react()],
  test: {
    environment: 'node',
    testTimeout: 30_000,
  },
})
