import { Button } from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';

const messages = {
  error: 'Не удалось загрузить данные объявлений.',
  unauthorized: 'Сессия истекла. Проверьте вход, чтобы продолжить.',
  forbidden: 'У вас нет доступа к этому объявлению.',
  not_found: 'Объявление не найдено.',
};

export function EquipmentFeedback({ status, retry }: {
  status: 'loading' | keyof typeof messages;
  retry(): void;
}) {
  const { retrySession } = useAuth();
  if (status === 'loading') return <p role="status">Загружаем данные…</p>;

  return (
    <div className="grid justify-items-start gap-3">
      <p role="alert">{messages[status]}</p>
      {status === 'error' && <Button onClick={retry}>Повторить</Button>}
      {status === 'unauthorized' && <Button onClick={retrySession}>Проверить сессию</Button>}
    </div>
  );
}
