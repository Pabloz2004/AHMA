import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the client runs on Vite (port 5173) and sends /api calls to the Express API.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: 'localhost',
    proxy: { '/api': { target: `http://127.0.0.1:${process.env.API_PORT ?? 3000}`, changeOrigin: false } },
    fs: { allow: ['..'] },
  },
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
});
