import { useRef, useState, type FormEvent } from 'react';
import type { BookingSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { bookingEquipment, bookingPeriod } from './bookingPresentation';
import type { useBookingDecision } from './OwnerDecision';

export function DisputeDialog({ booking, decision }: {
  booking: BookingSummary;
  decision: ReturnType<typeof useBookingDecision>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [comment, setComment] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState('');
  const pending = decision.pending !== null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = comment.trim();
    setError('');
    if (!trimmed) {
      setInvalid(true);
      field.current?.focus();
      return;
    }
    const outcome = await decision.decide(booking.id, { to_status: 'dispute', comment: trimmed });
    if (outcome && outcome !== 'error') {
      dialog.current?.close();
    } else if (outcome === 'error') {
      setError('Не удалось открыть спор. Повторите отправку.');
    }
  }

  return (
    <>
      <Button variant="outline" className="w-full text-destructive md:w-auto"
        aria-haspopup="dialog" disabled={pending} onClick={() => {
          dialog.current?.showModal();
          field.current?.focus();
        }}>
        Открыть спор
      </Button>
      <dialog ref={dialog} aria-labelledby="dispute-title" aria-describedby="dispute-description"
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[528px] overflow-auto rounded-2xl border border-border bg-background p-4 text-foreground shadow-xl backdrop:bg-navy/40 md:p-6"
        onCancel={(event) => { if (pending) event.preventDefault(); }}>
        <form noValidate onSubmit={submit} aria-busy={pending}>
          <h2 id="dispute-title" className="mb-2 text-2xl font-semibold text-navy">Открыть спор</h2>
          <p className="text-sm wrap-anywhere text-muted-foreground">{bookingEquipment(booking)} · {bookingPeriod(booking)}</p>
          <p id="dispute-description" className="mt-3 text-sm">Опишите, что произошло во время аренды.</p>
          <label className="mt-4 block text-sm font-semibold" htmlFor="dispute-comment">Комментарий <span aria-hidden="true">*</span></label>
          <textarea ref={field} id="dispute-comment" required rows={4} value={comment} readOnly={pending}
            placeholder="Опишите проблему" aria-invalid={invalid} aria-describedby="dispute-comment-hint"
            className="mt-2 w-full resize-y rounded-control border border-input px-3 py-2 text-base aria-invalid:border-destructive"
            onChange={(event) => {
              setComment(event.target.value);
              if (event.target.value.trim()) setInvalid(false);
            }} />
          <p id="dispute-comment-hint" role={invalid ? 'alert' : undefined}
            className={invalid ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
            {invalid ? 'Введите комментарий, чтобы открыть спор.' : 'Обязательное поле'}
          </p>
          {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
            <Button variant="outline" disabled={pending} onClick={() => dialog.current?.close()}>Отмена</Button>
            <Button type="submit" disabled={pending} aria-busy={pending}>
              {pending ? 'Открываем спор…' : 'Открыть спор'}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
