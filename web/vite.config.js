import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const api = `http://127.0.0.1:${process.env.PORT ?? 4310}`;
export default defineConfig({
  root: import.meta.dirname, plugins: [react(), tailwindcss()], server: { host: '127.0.0.1', port: Number(process.env.WEB_PORT ?? 5310), strictPort: true, watch: { awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 30 } }, proxy: { '/api': { target: api, changeOrigin: false } } },
  build: { target: 'es2023', chunkSizeWarningLimit: 900, rollupOptions: { output: { manualChunks: (id) => (/node_modules[\\/](three|@react-three)/.test(id) ? 'three' : /node_modules[\\/](recharts|d3-|victory)/.test(id) ? 'charts' : undefined) } } },
});
