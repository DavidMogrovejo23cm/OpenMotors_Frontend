import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      stream: path.resolve(__dirname, 'src/lib/mocks/streamMock.ts'),
    },
  },
  /* base absoluta ('/') por defecto para que rutas anidadas (/seguimiento/:token, /ordenes/:id,
     /inventario/escaneo, /perfiles/:id) resuelvan /assets/* en web/Vercel y Capacitor (https://localhost).
     Se puede sobreescribir con VITE_BASE_PATH=./ solo para builds file:// especiales. */
  base: process.env.VITE_BASE_PATH || '/',
  server: {
    port: 4200,
    open: true,
    proxy: {
      /* Redirige /api al backend FastAPI en desarrollo */
      '/static': { target: 'http://127.0.0.1:8080', changeOrigin: true },
      '/api': {
        target: 'http://127.0.0.1:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    /* Target conservador: transpila ??, ?. y demás a sintaxis compatible con
       WebViews antiguos (emuladores como LDPlayer traen Chromium viejo). */
    target: 'es2015',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('three') || id.includes('@react-three')) return 'three';
          if (id.includes('recharts') || id.includes('d3-') || id.includes('victory')) return 'charts';
          if (id.includes('react') || id.includes('react-dom') || id.includes('react-router')) return 'vendor';
          if (id.includes('gsap')) return 'gsap';
          if (id.includes('react-hook-form') || id.includes('zod') || id.includes('@hookform')) return 'forms';
          if (id.includes('lucide-react')) return 'icons';
          if (id.includes('axios')) return 'http';
        },
      },
    },
  },
});

