import { useEffect, useState } from 'react';

type Resource<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error' };

export function useResource<T>(load: (key: string, signal: AbortSignal) => Promise<T>, key: string, delay = 0) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; attempt: number; resource: Resource<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    function finish(resource: Resource<T>) {
      if (!controller.signal.aborted) setResult({ key, attempt, resource });
    }

    const timer = window.setTimeout(() => {
      void load(key, controller.signal).then(
        (data) => finish({ status: 'ready', data }),
        () => finish({ status: 'error' }),
      );
    }, delay);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [load, key, delay, attempt]);

  const resource: Resource<T> = result?.key === key && result.attempt === attempt
    ? result.resource
    : { status: 'loading' };
  return { ...resource, retry: () => setAttempt((current) => current + 1) };
}
