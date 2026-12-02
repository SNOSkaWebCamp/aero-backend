import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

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
          target: 'http://localhost:8000',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
        },
      },
    },
  };
});
