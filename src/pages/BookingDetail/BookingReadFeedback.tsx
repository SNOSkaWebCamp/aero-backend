import { Button } from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';

const messages = {
  unauthorized: 'Сессия истекла. Проверьте вход, чтобы продолжить.',
  forbidden: 'У вас нет доступа к этим заявкам.',
  not_found: 'Запрошенные данные не найдены.',
};

export function BookingReadFeedback({ status, retry }: {
  status: 'loading' | 'error' | keyof typeof messages;
  retry(): void;
}) {
  const { retrySession } = useAuth();
  if (status === 'loading') return <p role="status">Загружаем данные…</p>;

  return (
    <div className="grid justify-items-start gap-3">
      <p role="alert">{status === 'error' ? 'Не удалось загрузить данные заявки.' : messages[status]}</p>
      {status === 'error' && <Button onClick={retry}>Повторить</Button>}
      {status === 'unauthorized' && <Button onClick={retrySession}>Проверить сессию</Button>}
    </div>
  );
}
