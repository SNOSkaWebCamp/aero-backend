import type { FullConfig } from '@playwright/test';

export default async function catalogPreview({ projects }: FullConfig) {
  const { hostname, port } = new URL(projects[0].use.baseURL ?? '');
  const { preview } = await import('vite');
  const server = await preview({
    plugins: [{
      name: 'catalog-test-session',
      configurePreviewServer(previewServer) {
        previewServer.middlewares.use('/api/auth', (request, response, next) => {
          if (request.method === 'GET' && request.url === '/me') {
            response.writeHead(401);
            return response.end();
          }
          if (request.method === 'POST' && request.url === '/logout') {
            response.writeHead(204, { 'Set-Cookie': 'aero_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' });
            return response.end();
          }
          next();
        });
      },
    }],
    preview: { host: hostname, port: Number(port), strictPort: true, proxy: {} },
  });
  return () => server.close();
}
