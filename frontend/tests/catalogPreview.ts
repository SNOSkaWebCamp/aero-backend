import type { FullConfig } from '@playwright/test';

export default async function catalogPreview({ projects }: FullConfig) {
  const { hostname, port } = new URL(projects[0].use.baseURL ?? '');
  const { preview } = await import('vite');
  const server = await preview({
    preview: { host: hostname, port: Number(port), strictPort: true, proxy: {} },
  });
  return () => server.close();
}
