import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const proxyConfig = {
  '/api/deezer': {
    target: 'https://api.deezer.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/deezer/, ''),
  },
  '/api/imdb': {
    target: 'https://v3.sg.media-imdb.com',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/imdb/, ''),
  },
  '/api/openlibrary': {
    target: 'https://openlibrary.org',
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/openlibrary/, ''),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: proxyConfig,
  },
  preview: {
    proxy: proxyConfig,
  },
});
