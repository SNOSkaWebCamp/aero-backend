import { useEffect, useRef, useState } from 'react';
import { useResource } from './useResource';
import { catalogClient } from '../api/client';

export const loadCategories = (_key: string, signal: AbortSignal) => catalogClient.categories(signal);

export function useCategories() {
  return useResource(loadCategories, '');
}

type Page = Awaited<ReturnType<typeof catalogClient.list>>;
let snapshot: { key: string; data: Page } | undefined;

// The router restores scroll during layout, so restored cards must exist on the first render.
export function useCatalog(query: string, key: string) {
  const restored = snapshot?.key === key ? snapshot.data : undefined;
  const [data, setData] = useState(restored);
  const [requested, request] = useState<number | null>(restored ? null : 1);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (requested === null) return;
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    params.set('page', String(requested));
    const timer = window.setTimeout(async () => {
      try {
        const page = await catalogClient.list(params.toString(), controller.signal);
        if (controller.signal.aborted) return;
        const items = new Map(data?.items.map(item => [item.id, item]));
        for (const item of page.items) items.set(item.id, item);
        const merged = { ...page, items: [...items.values()] };
        snapshot = { key, data: merged };
        setData(merged);
      } catch {
        if (controller.signal.aborted) return;
        setFailed(true);
      }
      request(null);
    }, requested === 1 ? 250 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, key, requested, data]);

  const hasMore = data && data.page * data.size < data.total;
  useEffect(() => {
    if (!sentinel.current || !hasMore || requested !== null || failed) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) request(data.page + 1);
    }, { rootMargin: '0px 0px 150px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, requested, failed, data]);

  function retry() {
    setFailed(false);
    request((data?.page ?? 0) + 1);
  }
  return { data, failed, loading: requested !== null, sentinel, retry, hasMore };
}
