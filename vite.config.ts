import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api/wifi': {
        target: 'http://127.0.0.1:4321',
        changeOrigin: true,
      },
      '/api/fetch-url': {
        target: 'http://127.0.0.1:4321',
        changeOrigin: true,
      },
    },
  },
  optimizeDeps: {
    include: ['pdfjs-dist'],
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks: {
          pdfjs: ['pdfjs-dist'],
          xlsx: ['xlsx'],
          mammoth: ['mammoth'],
          markdown: ['marked', 'highlight.js', 'dompurify'],
        },
      },
    },
  },
});
