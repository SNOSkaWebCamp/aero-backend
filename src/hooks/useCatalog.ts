import { catalogClient } from '../api/client';
import { useResource } from './useResource';

export const loadCategories = (_key: string, signal: AbortSignal) => catalogClient.categories(signal);

export function useCatalog(query: string) {
  const list = useResource(catalogClient.list, query, 250);
  const categories = useResource(loadCategories, '');
  return { list, categories };
}
