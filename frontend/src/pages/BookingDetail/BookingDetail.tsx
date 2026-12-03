import { useEffect, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { bookingClient } from '../../api/client';
import { bookingStatusLabels, isBookingStatus, type BookingDetail as BookingData } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { paths } from '../../routes';
import { DisputeDialog } from './DisputeDialog';
import { DisputeResolution } from './DisputeResolution';
import { BookingReadFeedback } from './BookingReadFeedback';
import { bookingEquipment, bookingMoney, bookingPeriod } from './bookingPresentation';
import { DecisionFeedback, OwnerDecision, OwnerStatus, useBookingDecision } from './OwnerDecision';

const reasons: Record<string, string> = {
  rejected_by_owner: 'Владелец отклонил заявку',
  cancelled_by_renter: 'Арендатор отменил заявку',
  cancelled_by_owner: 'Владелец отменил заявку',
  expired: 'Срок заявки истёк',
};
const cancellationEvents: Record<string, string> = {
  rejected_by_owner: 'Заявка отклонена владельцем',
  cancelled_by_renter: 'Заявка отменена арендатором',
  cancelled_by_owner: 'Заявка отменена владельцем',
  expired: 'Заявка отменена автоматически',
};
const eventTime = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
const panel = 'rounded-control border border-border p-4 md:p-6';
const depositLabels: Record<string, string> = {
  pending: 'Ожидается залог',
  held: 'Залог получен',
  returned: 'Залог возвращён',
  withheld: 'Залог удержан',
};

export function BookingDetailsContent({ booking, decision, owner, renter, admin = false }: {
  booking: BookingData;
  decision: ReturnType<typeof useBookingDecision>;
  owner: boolean;
  renter: boolean;
  admin?: boolean;
}) {
  const history = [...booking.status_history].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const reason = booking.cancel_reason;
  const cancellation = booking.status === 'cancelled' ? history.find((event) => event.to_status === 'cancelled') : undefined;
  const expired = booking.status === 'cancelled' && reason === 'expired';
  const expiryComment = expired ? cancellation?.comment?.trim() : undefined;
  const canDispute = booking.status === 'active' && (owner || renter);
  const canCancel = owner ? booking.status === 'confirmed'
    : renter && (booking.status === 'sent' || booking.status === 'confirmed');
  const cancelButton = canCancel && (
    <Button variant="outline"
      disabled={decision.pending !== null} aria-busy={decision.pending === booking.id}
      onClick={() => decision.decide(booking.id, {
        to_status: 'cancelled',
        cancel_reason: owner ? 'cancelled_by_owner' : 'cancelled_by_renter',
      })}>
      Отменить заявку
    </Button>
  );
  const hasDeposit = Number(booking.deposit_amount) > 0;
  const depositStatus = booking.deposit_status;

  return (
    <div className={`grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,1fr)_clamp(272px,35vw,384px)] md:gap-6 ${(owner || canDispute) ? 'max-md:rounded-control max-md:border max-md:border-border max-md:bg-background max-md:p-4 max-md:[&>section]:border-0 max-md:[&>section]:p-0' : ''}`}>
      <section className={panel}>
        <h2 className="text-lg font-semibold text-navy">Сводка заявки</h2>
        <dl className="mt-4 grid gap-4 text-sm">
          <div><dt className="text-muted-foreground">Оборудование</dt><dd className="mt-1 font-medium wrap-anywhere">{bookingEquipment(booking)}</dd></div>
          <div><dt className="text-muted-foreground">Период аренды</dt><dd className="mt-1">{bookingPeriod(booking)}</dd></div>
          {(owner || admin) && (
            <div><dt className="text-muted-foreground">Арендатор</dt><dd className="mt-1 wrap-anywhere">{booking.renter_name || booking.renter_id}</dd></div>
          )}
          {!owner && (
            <div><dt className="text-muted-foreground">Текущий статус</dt><dd className="mt-1"><StatusBadge status={booking.status} label={expired ? 'Отменена автоматически' : undefined} /></dd></div>
          )}
          {booking.status === 'cancelled' && reason && (
            <div>
              <dt className="text-muted-foreground">Причина отмены</dt>
              <dd className="mt-1 wrap-anywhere">{expiryComment || (Object.hasOwn(reasons, reason) ? reasons[reason] : reason)}</dd>
            </div>
          )}
        </dl>
        {booking.status === 'cancelled' && (
          <p className="mt-3 text-sm text-muted-foreground">
            Даты этой заявки освобождены.
            {hasDeposit && depositStatus === 'held' && ' Возврат залога согласуйте напрямую.'}
          </p>
        )}
        {renter && expired && <Link className="mt-3 inline-flex min-h-11 items-center text-sm underline" to={paths.catalog}>В каталог</Link>}
        {!owner && canDispute && <div className="mt-4"><DisputeDialog booking={booking} decision={decision} /></div>}
        {!owner && cancelButton && <div className="mt-4">{cancelButton}</div>}
      </section>
      <section className={owner ? `${panel} md:col-start-2 md:row-start-2` : panel}>
        <h2 className="text-lg font-semibold text-navy">Стоимость</h2>
        <dl className="mt-4 grid gap-3 text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-3">
          <div><dt>Цена за день</dt><dd>{bookingMoney(booking.price_per_day)}</dd></div>
          <div className="border-t border-border pt-3"><dt>Стоимость аренды</dt><dd className="font-semibold">{bookingMoney(booking.total_price)}</dd></div>
          <div><dt>Залог</dt><dd>{hasDeposit ? bookingMoney(booking.deposit_amount) : 'Без залога'}</dd></div>
        </dl>
        {hasDeposit && !(booking.status === 'cancelled' && depositStatus === 'pending') && Object.hasOwn(depositLabels, depositStatus) && (
          <p className="mt-3 text-sm text-muted-foreground">{depositLabels[depositStatus]}</p>
        )}
      </section>
      {owner && (
        <section className={`${panel} grid gap-3 md:col-start-2 md:row-start-1`}>
          <h2 className="text-lg font-semibold text-navy">Статус заявки</h2>
          <div>{expired ? <StatusBadge status={booking.status} label="Отменена автоматически" /> : <OwnerStatus booking={booking} />}</div>
          <OwnerDecision booking={booking} pending={decision.pending} decide={decision.decide} />
          {canDispute && <DisputeDialog booking={booking} decision={decision} />}
          {cancelButton}
        </section>
      )}
      {admin && booking.status === 'dispute' && (
        <section className={`${panel} grid gap-3 md:col-start-2 md:row-start-2`}>
          <h2 className="text-lg font-semibold text-navy">Решение по спору</h2>
          <DisputeResolution booking={booking} decision={decision} />
        </section>
      )}
      <section className={`${panel} md:col-start-1 md:row-start-2`}>
        <h2 className="text-lg font-semibold text-navy">История заявки</h2>
        {history.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Событий пока нет.</p> : (
          <ol className="mt-4 space-y-4">
            {history.map((event) => (
              <li key={event.id} className="border-l-2 border-ring pl-4 text-sm wrap-anywhere">
                <p className="font-medium">{event === cancellation && reason && Object.hasOwn(cancellationEvents, reason)
                  ? cancellationEvents[reason]
                  : isBookingStatus(event.to_status) ? bookingStatusLabels[event.to_status] : event.to_status}</p>
                <time className="text-muted-foreground" dateTime={event.created_at}>{eventTime.format(new Date(event.created_at))}</time>
                {event.comment && <p className="mt-1 whitespace-pre-wrap">{event.comment}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

export function BookingDetailPage() {
  const { id = '' } = useParams();
  return <BookingDetailRoute key={id} id={id} />;
}

function BookingDetailRoute({ id }: { id: string }) {
  const { session } = useAuth();
  const { state } = useLocation();
  const detail = useResource(bookingClient.detail, id);
  const heading = useRef<HTMLHeadingElement>(null);
  const decision = useBookingDecision(detail.retry);

  useEffect(() => {
    if (decision.outcome) heading.current?.focus({ preventScroll: true });
  }, [decision.outcome]);
  const owner = session?.role === 'owner';
  const admin = session?.role === 'admin';
  const filter = isBookingStatus(state?.bookingStatus) ? `?status=${state.bookingStatus}` : '';
  const back = admin ? { href: paths.adminDisputes, label: 'К спорам' } :
    owner ? { href: paths.ownerRequests, label: 'К входящим заявкам' } :
      { href: paths.bookings + filter, label: 'К моим заявкам' };

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <Link className="inline-flex min-h-11 items-center text-sm" to={back.href}>{back.label}</Link>
      <h1 ref={heading} tabIndex={-1} className="mt-2 mb-6 text-[26px] font-bold text-navy md:text-[32px]">Детали заявки</h1>
      <DecisionFeedback outcome={decision.outcome} />
      {detail.status !== 'ready' ? <BookingReadFeedback status={detail.status} retry={detail.retry} /> :
        detail.data.status === 'ok' ? (
          <BookingDetailsContent booking={detail.data.data} decision={decision} owner={owner} admin={admin}
            renter={session?.role === 'renter' && session.id === detail.data.data.renter_id} />
        ) :
          <BookingReadFeedback status={detail.data.status} retry={detail.retry} />}
    </div>
  );
}
