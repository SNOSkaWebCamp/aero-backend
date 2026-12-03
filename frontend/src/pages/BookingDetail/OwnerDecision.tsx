import { useRef, useState } from 'react';
import { bookingClient } from '../../api/client';
import type { BookingSummary } from '../../api/types';
import { StatusBadge } from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';

type Decision = Parameters<typeof bookingClient.decide>[1];
type Outcome = Awaited<ReturnType<typeof bookingClient.decide>> | 'error';

export const decisionMessages: Record<Outcome, string> = {
  ok: 'Решение сохранено.',
  conflict: 'Статус заявки уже изменился на сервере.',
  unauthorized: 'Сессия истекла. Проверьте вход, чтобы продолжить.',
  forbidden: 'У вас нет доступа к изменению этой заявки.',
  not_found: 'Заявка больше недоступна.',
  error: 'Не удалось получить результат операции. Проверьте актуальный статус заявки.',
};

export function useBookingDecision(reload: () => void) {
  const inFlight = useRef(false);
  const [pending, setPending] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function decide(id: string, decision: Decision) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(id);
    setOutcome(null);
    let result: Outcome;
    try {
      result = await bookingClient.decide(id, decision);
    } catch {
      result = 'error';
    }
    if (decision.to_status !== 'dispute' || result !== 'error') {
      setOutcome(result);
      reload();
    }
    setPending(null);
    inFlight.current = false;
    return result;
  }

  return { decide, pending, outcome };
}

export function DecisionFeedback({ outcome }: { outcome: Outcome | null }) {
  return outcome && <p className="mb-4 text-sm" role={outcome === 'ok' ? 'status' : 'alert'}>{decisionMessages[outcome]}</p>;
}

export function OwnerStatus({ booking }: { booking: BookingSummary }) {
  return <StatusBadge status={booking.status} label={booking.status === 'sent' ? 'Ожидает решения' : undefined} />;
}

export function ownerRequestNote({ status, cancel_reason }: BookingSummary) {
  if (status === 'sent') return 'Ответьте на заявку в течение 24 часов.';
  if (status === 'confirmed') return 'Даты остаются зарезервированы.';
  if (status === 'cancelled' && cancel_reason === 'rejected_by_owner') {
    return 'Заявка отклонена. Даты снова доступны для бронирования.';
  }
}

export function OwnerDecision({ booking, pending, decide, compact }: {
  booking: BookingSummary;
  pending: string | null;
  decide(id: string, decision: Decision): void;
  compact?: boolean;
}) {
  const { id, status } = booking;
  const note = ownerRequestNote(booking);
  const hasDeposit = Number(booking.deposit_amount) > 0;
  if (!compact && (status === 'confirmed' || status === 'active')) {
    const handoff = status === 'confirmed';
    return (
      <>
        <p className="text-sm">
          {handoff
            ? 'Отметьте выдачу после передачи оборудования арендатору.'
            : 'Отметьте возврат после получения оборудования от арендатора.'}
          {hasDeposit && (handoff
            ? ' Получение залога фиксируется вместе с выдачей.'
            : ' Верните залог арендатору полностью.')}
        </p>
        <Button disabled={pending !== null} aria-busy={pending === id}
          onClick={() => decide(id, { to_status: handoff ? 'active' : 'completed' })}>
          {handoff ? (hasDeposit ? 'Отметить выдачу и залог' : 'Отметить выдачу') : 'Отметить возврат'}
        </Button>
      </>
    );
  }
  if (status !== 'sent') return note && <p className="text-sm">{note}</p>;

  const suffix = compact ? '' : ' заявку';
  const confirm = (
    <Button disabled={pending !== null} aria-busy={pending === id} onClick={() => decide(id, { to_status: 'confirmed' })}>
      Подтвердить{suffix}
    </Button>
  );
  const decline = (
    <Button variant={compact ? "secondary" : "outline"} className={compact ? "text-destructive" : undefined}
      disabled={pending !== null} aria-busy={pending === id} onClick={() => decide(id, { to_status: 'cancelled', cancel_reason: 'rejected_by_owner' })}>
      Отклонить{suffix}
    </Button>
  );
  return (
    <>
      <p className="text-sm">{pending === id ? 'Сохраняем решение…' : note}</p>
      <div className={compact ? 'flex flex-wrap gap-3' : 'grid gap-2'}>
        {compact ? <>{decline}{confirm}</> : <>{confirm}{decline}</>}
      </div>
    </>
  );
}
