import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { BusyDateRange } from '../../api/types';
import { dateTime, dayMs, isoDay, localToday } from '../../dates';
import { Button } from '../ui/Button';

const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const keyOffsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const monthButtonClass = 'size-11 text-xl disabled:hover:bg-transparent';

export function overlaps(from: string, to: string, busy: BusyDateRange[]) {
  return busy.some(({ start_date, end_date }) => from <= end_date && to >= start_date);
}

interface Props {
  from: string;
  to: string;
  busy?: BusyDateRange[];
  minDate?: string;
  label?: string;
  onSelect: (day: string) => void;
}

export function BookingCalendar({ from, to, busy = [], minDate = localToday(), label = 'Календарь бронирования', onSelect }: Props) {
  const today = localToday();
  const helpId = useId();
  const [active, setActive] = useState(() => Number.isFinite(dateTime(from)) && from >= minDate ? from : minDate);
  const activeButton = useRef<HTMLButtonElement>(null);
  const keyboardMove = useRef(false);
  const month = active.slice(0, 7);
  const monthStart = new Date(month + '-01');
  const nextMonth = new Date(monthStart);
  nextMonth.setUTCMonth(monthStart.getUTCMonth() + 1);
  const firstColumn = (monthStart.getUTCDay() + 6) % 7;
  const monthLength = (nextMonth.getTime() - monthStart.getTime()) / dayMs;

  useLayoutEffect(() => {
    if (keyboardMove.current) {
      activeButton.current?.focus();
      keyboardMove.current = false;
    }
  }, [active]);

  function changeMonth(offset: number) {
    const target = new Date(monthStart);
    target.setUTCMonth(target.getUTCMonth() + offset);
    const first = isoDay(target);
    setActive(first < minDate ? minDate : first);
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offset = keyOffsets[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const target = isoDay(new Date(dateTime(date) + offset * dayMs));
    if (target.slice(0, 7) < minDate.slice(0, 7) || !Number.isFinite(dateTime(target))) return;
    keyboardMove.current = true;
    setActive(target);
  }

  return (
    <div aria-label={label} role="group" className="grid gap-2">
      <div className="flex items-center justify-between gap-1">
        <Button className={monthButtonClass} variant="ghost" aria-label="Предыдущий месяц"
          disabled={month <= minDate.slice(0, 7)} onClick={() => changeMonth(-1)}>‹</Button>
        <h3 className="text-center text-sm font-semibold first-letter:uppercase" aria-live="polite">{monthFormat.format(monthStart)}</h3>
        <Button className={monthButtonClass} variant="ghost" aria-label="Следующий месяц"
          disabled={month === '9999-12'} onClick={() => changeMonth(1)}>›</Button>
      </div>
      <p id={helpId} className="sr-only">Tab перемещает фокус по доступным датам, стрелки — по всем дням календаря. Enter или пробел выбирает день.</p>
      <div className="grid grid-cols-7 gap-1 text-center" role="group" aria-label="Дни месяца" aria-describedby={helpId}>
        {weekdays.map((day) => <span key={day} aria-hidden="true" className="pb-1 text-xs text-muted-foreground">{day}</span>)}
        {Array.from({ length: firstColumn }, (_, index) => <span key={index} aria-hidden="true" />)}
        {Array.from({ length: monthLength }, (_, index) => {
          const date = month + '-' + String(index + 1).padStart(2, '0');
          const occupied = overlaps(date, date, busy);
          const past = date < today;
          const unavailable = date < minDate || occupied;
          const selected = date === from || (Boolean(to) && from <= date && date <= to);
          return (
            <Button variant="ghost"
              key={date} type="button" ref={date === active ? activeButton : undefined}
              tabIndex={unavailable ? -1 : 0} aria-current={date === today ? 'date' : undefined}
              aria-label={dayFormat.format(dateTime(date)) + (past ? ', прошедшая дата' : occupied ? ', занято' : unavailable ? ', недоступно' : '')}
              aria-disabled={unavailable} aria-pressed={selected}
              className={`focus-visible:outline-offset-0 focus-visible:outline-primary ${unavailable
                ? 'cursor-default bg-muted text-muted-foreground line-through'
                : selected ? 'bg-navy font-semibold text-white hover:bg-navy' : 'aria-[current=date]:bg-muted aria-[current=date]:font-semibold'}`}
              onKeyDown={(event) => moveFocus(event, date)}
              onFocus={() => setActive(date)}
              onClick={() => { if (!unavailable) onSelect(date); }}
            >{index + 1}</Button>
          );
        })}
      </div>
    </div>
  );
}
