import { generatePath, Link } from 'react-router-dom';
import { bookingClient } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { useResource } from '../../hooks/useResource';
import { paths } from '../../routes';
import { bookingEquipment, bookingMoney, bookingPeriod } from '../BookingDetail/bookingPresentation';
import { AdminData } from './AdminFeedback';

export function AdminDisputes() {
  const disputes = useResource(bookingClient.list, 'dispute');
  return (
    <section>
      <h1 className="mb-5 text-[26px] font-bold text-navy md:text-[32px]">Споры</h1>
      <AdminData resource={disputes}>{(bookings) => bookings.length === 0 ? <p>Открытых споров нет.</p> : (
        <ul className="grid gap-3">
          {bookings.map((booking) => (
            <li key={booking.id} className="grid items-center gap-3 rounded-control border border-border p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <div>
                <h2 className="font-semibold wrap-anywhere text-navy">{bookingEquipment(booking)}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{bookingPeriod(booking)}</p>
                <p className="mt-1 text-sm">Залог {bookingMoney(booking.deposit_amount)}</p>
              </div>
              <Button asChild variant="outline">
                <Link to={generatePath(paths.adminDispute, { id: encodeURIComponent(booking.id) })}
                  aria-label={`Подробнее о споре по заявке на ${bookingEquipment(booking)}`}>
                  Открыть заявку
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}</AdminData>
    </section>
  );
}
