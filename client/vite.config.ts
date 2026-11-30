import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// https://vite.dev/config/
export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');

  // Un build de producción sin URL de la API apuntaría en silencio a localhost:
  // se corta el build para detectar el error de configuración en Vercel.
  if (command === 'build' && mode === 'production' && !env.VITE_API_URL && !env.VITE_API_BASE_URL) {
    throw new Error(
      'Falta VITE_API_URL para el build de producción (ej.: https://cumpa-2dp6.vercel.app/api).'
    );
  }

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      // Solo localhost: exponer el dev server a la red local permite leer archivos del proyecto
      host: 'localhost',
    },
    build: {
      rollupOptions: {
        output: {
          // Librerías en un chunk propio: cambian poco y quedan cacheadas entre deploys
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
  };
});
