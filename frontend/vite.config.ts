import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

const backend = process.env.AERO_BACKEND_URL ?? 'http://127.0.0.1:8000';

export default defineConfig(async ({ command, mode, isPreview }): Promise<UserConfig> => {
  const demo = command === 'serve' && mode === 'mock' && !isPreview;
  return {
    plugins: [react(), tailwindcss(), demo && [
      (await import('./dev/mockAuth')).mockAuth(),
      (await import('./dev/mockCatalog')).mockCatalog(),
    ]],
    server: {
      proxy: demo ? undefined : {
        '/api': {
          target: backend,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
        },
        '/uploads': { target: backend, changeOrigin: true },
      },
    },
  };
});
