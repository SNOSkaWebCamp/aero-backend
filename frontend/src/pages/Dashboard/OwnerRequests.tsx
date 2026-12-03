import { useEffect, useRef } from 'react';
import { generatePath, Link } from 'react-router-dom';
import { bookingClient } from '../../api/client';
import type { BookingSummary } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { useResource } from '../../hooks/useResource';
import { paths } from '../../routes';
import { BookingReadFeedback } from '../BookingDetail/BookingReadFeedback';
import { bookingEquipment, bookingMoney, bookingPeriod } from '../BookingDetail/bookingPresentation';
import { DecisionFeedback, OwnerDecision, OwnerStatus, ownerRequestNote, useBookingDecision } from '../BookingDetail/OwnerDecision';

function OwnerRequestLink({ booking }: { booking: BookingSummary }) {
  return (
    <Button asChild variant="secondary" className="w-full lg:w-auto">
      <Link to={generatePath(paths.booking, { id: encodeURIComponent(booking.id) })}
        aria-label={`Подробнее о заявке на ${bookingEquipment(booking)}`}>
        Подробнее
      </Link>
    </Button>
  );
}

export function OwnerRequests() {
  const list = useResource(bookingClient.incomingRequests, '');
  const decision = useBookingDecision(list.retry);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (decision.outcome) heading.current?.focus({ preventScroll: true });
  }, [decision.outcome]);
  const status = list.status === 'ready' ? list.data.status : list.status;
  const bookings = list.status === 'ready' && list.data.status === 'ok' ? list.data.data : [];

  return (
    <section className="mx-auto max-w-[1200px]" aria-labelledby="owner-requests-title">
      <h1 ref={heading} tabIndex={-1} id="owner-requests-title" className="mb-6 text-[26px] font-bold text-navy md:text-[32px]">Входящие заявки</h1>
      <DecisionFeedback outcome={decision.outcome} />
      {status !== 'ok' ? <BookingReadFeedback status={status} retry={list.retry} /> : bookings.length === 0 ? (
        <p role="status" className="rounded-control border border-border p-4">Входящих заявок пока нет.</p>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-control border border-border lg:block">
            <table aria-label="Входящие заявки" className="w-full table-fixed text-left text-sm [&_td]:wrap-anywhere [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-3">
              <thead className="bg-muted text-navy">
                <tr>
                  <th scope="col" className="w-[23%]">Оборудование</th>
                  <th scope="col" className="w-[14%]">Арендатор</th>
                  <th scope="col" className="w-[18%]">Период</th>
                  <th scope="col">Аренда</th>
                  <th scope="col">Залог</th>
                  <th scope="col" className="w-[28%]">Статус</th>
                </tr>
              </thead>
              {bookings.map((booking) => {
                const note = ownerRequestNote(booking, decision.pending === booking.id);
                return (
                  <tbody key={booking.id} className="border-t border-border">
                    <tr className="align-middle">
                      <td className="font-semibold wrap-anywhere">{bookingEquipment(booking)}</td>
                      <td className="wrap-anywhere">{booking.renter_name || booking.renter_id}</td>
                      <td>{bookingPeriod(booking)}</td>
                      <td>{bookingMoney(booking.total_price)}</td>
                      <td>{bookingMoney(booking.deposit_amount)}</td>
                      <td>
                        <div className="grid justify-items-start gap-2">
                          <OwnerStatus booking={booking} />
                          <OwnerRequestLink booking={booking} />
                        </div>
                      </td>
                    </tr>
                    {note && (
                      <tr className="bg-muted/45">
                        <td colSpan={5}>{note}</td>
                        <td>
                          <OwnerDecision booking={booking} pending={decision.pending} decide={decision.decide} compact />
                        </td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>
          </div>
          <ul aria-label="Входящие заявки" className="grid gap-3 lg:hidden">
            {bookings.map((booking) => {
              const note = ownerRequestNote(booking);
              return (
                <li key={booking.id} className="rounded-control border border-border bg-background p-4">
                  <OwnerStatus booking={booking} />
                  {note && <p className="mt-2 text-sm">{note}</p>}
                  <div className="my-3 rounded-control bg-muted p-3">
                    <h2 className="font-semibold wrap-anywhere">{bookingEquipment(booking)}</h2>
                    <dl className="mt-2 grid gap-2 text-sm [&>div]:flex [&>div]:flex-wrap [&>div]:justify-between [&>div]:gap-x-3">
                      {[
                        ['Арендатор', booking.renter_name || booking.renter_id],
                        ['Даты аренды', bookingPeriod(booking)],
                        ['Стоимость аренды', bookingMoney(booking.total_price)],
                        ['Залог', bookingMoney(booking.deposit_amount)],
                      ].map(([label, value]) => (
                        <div key={label}><dt>{label}</dt><dd className="wrap-anywhere">{value}</dd></div>
                      ))}
                    </dl>
                  </div>
                  <OwnerRequestLink booking={booking} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
