import { bookingStatusLabels, type BookingStatus } from '../../api/types';

const colors: Record<BookingStatus, string> = {
  sent: 'bg-amber-100 text-amber-900',
  confirmed: 'bg-blue-100 text-blue-900',
  active: 'bg-violet-100 text-violet-900',
  completed: 'bg-emerald-100 text-emerald-900',
  cancelled: 'bg-slate-100 text-slate-800',
  dispute: 'bg-rose-100 text-rose-900',
};

export function StatusBadge({ status, label = bookingStatusLabels[status] }: { status: BookingStatus; label?: string }) {
  return (
    <span className={`inline-block max-w-full rounded-full px-2.5 py-1 text-sm font-medium wrap-anywhere ${colors[status]}`}>
      {label}
    </span>
  );
}
