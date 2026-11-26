import { defineConfig } from '@playwright/test'

// Recorrido de la aplicación COMPILADA contra deejota-staging. Se lanza solo desde scripts/staging/e2e-staging.mjs, que pone las variables
// públicas VITE_* de staging, crea cuentas ficticias y las elimina al terminar. Nunca usa claves privilegiadas en el navegador.
export default defineConfig({
  testDir: './e2e-staging',
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 25_000 },
  outputDir: 'qa/staging/playwright',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', actionTimeout: 25_000 },
  webServer: {
    command: 'npx vite build --outDir qa/staging/dist --emptyOutDir && npx vite preview --outDir qa/staging/dist --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
