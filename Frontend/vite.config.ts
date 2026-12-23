import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const proxyTarget = env.VITE_PROXY_TARGET || 'http://localhost:8080';

  // The browser calls the dev/preview server same-origin, so the proxy should not forward
  // the browser's Origin header: Spring's CORS allow-list only covers direct browser origins.
  // Removing Origin also makes Spring's WebSocket handshake accept proxied /ws upgrades.
  const proxy = {
    target: proxyTarget,
    changeOrigin: true,
    configure: (proxyServer: {
      on: (
        event: 'proxyReq' | 'proxyReqWs',
        listener: (proxyReq: { removeHeader: (name: string) => void }) => void,
      ) => void;
    }) => {
      const stripOrigin = (proxyReq: { removeHeader: (name: string) => void }) => {
        proxyReq.removeHeader('origin');
      };
      proxyServer.on('proxyReq', stripOrigin);
      proxyServer.on('proxyReqWs', stripOrigin);
    },
  };
  const wsProxy = { ...proxy, ws: true };

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': proxy,
        '/ws': wsProxy,
      },
    },
    preview: {
      port: 4173,
      proxy: {
        '/api': proxy,
        '/ws': wsProxy,
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      restoreMocks: true,
      unstubGlobals: true,
    },
  };
});
