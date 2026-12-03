import { useState, type FormEvent } from 'react';
import type { BookingDetail } from '../../api/types';
import { Button } from '../../components/ui/Button';
import type { useBookingDecision } from './OwnerDecision';

export function DisputeResolution({ booking, decision }: {
  booking: BookingDetail;
  decision: ReturnType<typeof useBookingDecision>;
}) {
  const [resolution, setResolution] = useState<'' | 'returned' | 'withheld'>('');
  const [comment, setComment] = useState('');
  const hasDeposit = Number(booking.deposit_amount) > 0;
  const pending = decision.pending !== null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = comment.trim();
    if (pending || !trimmed || (hasDeposit && !resolution)) return;
    void decision.decide(booking.id, {
      to_status: 'completed',
      comment: trimmed,
      deposit_resolution: hasDeposit && resolution ? resolution : undefined,
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-3" aria-busy={pending}>
      {hasDeposit && (
        <div className="grid gap-1">
          <label htmlFor="deposit-resolution" className="text-sm font-semibold">Решение по залогу</label>
          <select id="deposit-resolution" required value={resolution} disabled={pending}
            className="min-h-11 rounded-control border border-input bg-background px-3 text-base md:text-sm"
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'returned' || value === 'withheld' || value === '') setResolution(value);
            }}>
            <option value="">Выберите решение</option>
            <option value="returned">Вернуть залог</option>
            <option value="withheld">Удержать залог</option>
          </select>
        </div>
      )}
      <div className="grid gap-1">
        <label htmlFor="resolution-comment" className="text-sm font-semibold">Комментарий к решению</label>
        <textarea id="resolution-comment" required rows={3} value={comment} readOnly={pending}
          className="w-full resize-y rounded-control border border-input bg-background px-3 py-2 text-base md:text-sm"
          onChange={(event) => setComment(event.target.value)} />
      </div>
      <Button type="submit" disabled={pending || !comment.trim() || (hasDeposit && !resolution)}>
        {pending ? 'Сохраняем…' : 'Завершить спор'}
      </Button>
    </form>
  );
}
