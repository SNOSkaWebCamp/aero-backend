export const dayMs = 86_400_000;
export const maxRentalDays = 14;

export function isoDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function localToday() {
  const now = new Date();
  return isoDay(new Date(now.getTime() - now.getTimezoneOffset() * 60_000));
}

export function dateTime(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && isoDay(date) === value ? date.getTime() : NaN;
}

export function rentalDays(from: string, to: string) {
  return (dateTime(to) - dateTime(from)) / dayMs + 1;
}
