import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/**
 * Yandex Games loads `/sdk.js` from the platform host. In local dev that file
 * does not exist, so we serve a mock instead. Never shipped: `apply: 'serve'`
 * and the file lives outside `public/`.
 */
function devSdkMock(): Plugin {
  return {
    name: 'sunset-dev-sdk-mock',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0];
        if (path !== '/sdk.js') {
          next();
          return;
        }
        const source = readFileSync(new URL('./dev/sdk-mock.js', import.meta.url), 'utf8');
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(source);
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [devSdkMock()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
  },
});
