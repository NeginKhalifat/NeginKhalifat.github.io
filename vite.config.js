import { defineConfig } from 'vite'
// Relative asset paths work at a root domain and under github.io/<repo>/.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 700 } })
