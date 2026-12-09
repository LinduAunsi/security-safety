import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Build masuk ke public/ Laravel (index.html + assets/), dilayani `php artisan serve` di port 3000.
// publicDir mati: file statis (logo, favicon) langsung berada di public/ Laravel.
// Dev: `npm run dev` (port 5175) + `php artisan serve` (port 8000) untuk /api.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  build: { outDir: 'public', emptyOutDir: false },
  server: {
    host: true,
    port: 5175,
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
