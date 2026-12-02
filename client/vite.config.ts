import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export function resolveApiOrigin(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const rawApiUrl =
    env.VITE_API_BASE_URL ||
    env.VITE_API_URL ||
    process.env.VITE_API_BASE_URL ||
    process.env.VITE_API_URL;

  if (command === 'build' && mode === 'production' && !rawApiUrl) {
    throw new Error(
      'Falta VITE_API_URL para el build de producción (ej.: https://cumpa-2dp6.vercel.app/api).'
    );
  }

  const apiOrigin = resolveApiOrigin(rawApiUrl);
  const apiPreconnectPlugin: Plugin = {
    name: 'api-preconnect',
    transformIndexHtml() {
      if (!apiOrigin) return [];
      return [
        {
          tag: 'link',
          attrs: { rel: 'preconnect', href: apiOrigin, crossorigin: true },
          injectTo: 'head',
        },
      ];
    },
  };

  return {
    plugins: [react(), apiPreconnectPlugin],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      host: 'localhost',
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
    },
  };
});
