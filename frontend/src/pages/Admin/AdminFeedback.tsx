import { useRef, useState, type ReactNode } from 'react';
import { AdminWriteError } from '../../api/client';
import type { AuthorizedReadResult } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';
import type { useResource } from '../../hooks/useResource';

export function AdminData<T>({ resource, children }: {
  resource: ReturnType<typeof useResource<AuthorizedReadResult<T>>>;
  children(data: T): ReactNode;
}) {
  const { retrySession } = useAuth();
  if (resource.status === 'loading') return <p role="status">Загружаем данные…</p>;
  if (resource.status === 'error') {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert">Не удалось загрузить данные.</p>
        <Button variant="outline" onClick={resource.retry}>Повторить</Button>
      </div>
    );
  }
  switch (resource.data.status) {
    case 'ok': return children(resource.data.data);
    case 'unauthorized': return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert">Сессия истекла.</p>
        <Button variant="outline" onClick={retrySession}>Проверить сессию</Button>
      </div>
    );
    case 'forbidden': return <p role="alert">Этот раздел доступен администраторам.</p>;
    case 'not_found': return <p role="alert">Данные не найдены.</p>;
  }
}

export function useAdminAction(reload: () => void) {
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string }>();

  async function run(write: () => Promise<void>, success: string) {
    if (running.current) return false;
    running.current = true;
    setPending(true);
    setNotice(undefined);
    try {
      await write();
      setNotice({ error: false, message: success });
      reload();
      return true;
    } catch (error) {
      const known = error instanceof AdminWriteError;
      setNotice({
        error: true,
        message: known ? error.message : 'Ответ сервера недоступен. Проверьте актуальные данные.',
      });
      if (!known || error.status === 404 || error.status >= 500) reload();
      return false;
    } finally {
      running.current = false;
      setPending(false);
    }
  }

  return { pending, notice, run };
}

export function AdminNotice({ notice }: { notice: ReturnType<typeof useAdminAction>['notice'] }) {
  if (!notice) return null;
  return (
    <p role={notice.error ? 'alert' : 'status'}
      className={`mb-4 rounded-control px-4 py-3 text-sm ${notice.error ? 'bg-accent text-destructive' : 'bg-muted text-navy'}`}>
      {notice.message}
    </p>
  );
}
