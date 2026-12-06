import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Vite configuration with seamless backend proxy to Express on port 5001
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 3001,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
        secure: false,
        ws: true,
      },
      '/uploads': {
        target: 'http://localhost:5001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});

