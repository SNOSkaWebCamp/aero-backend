import type { BookingSummary } from '../../api/types';
import { dateTime } from '../../dates';

const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
const periodFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const plural = new Intl.PluralRules('ru-RU');

export const bookingMoney = (amount: string) => currency.format(Number(amount));

export function bookingPeriod(booking: Pick<BookingSummary, 'start_date' | 'end_date' | 'days'>) {
  const { start_date, end_date, days } = booking;
  const form = plural.select(days);
  const unit = form === 'one' ? 'день' : form === 'few' ? 'дня' : 'дней';
  return `${periodFormat.formatRange(dateTime(start_date), dateTime(end_date))} · ${days} ${unit}`;
}

export function bookingEquipment(booking: BookingSummary) {
  return booking.equipment_title?.trim() || `Оборудование ${booking.equipment_id}`;
}
