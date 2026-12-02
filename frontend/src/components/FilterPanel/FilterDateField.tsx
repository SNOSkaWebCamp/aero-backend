import { useId, useRef } from 'react';
import { BookingCalendar } from '../BookingCalendar';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Popover } from '../ui/Popover';

export function FilterDateField({ label, pickerLabel, min, value, errorId, onChange }: {
  label: string;
  pickerLabel: string;
  min: string;
  value: string;
  errorId?: string;
  onChange(date: string): void;
}) {
  const id = useId();
  const picker = useRef<HTMLDivElement>(null);

  return (
    <div className="grid gap-1.5">
      <label htmlFor={id}>{label}</label>
      <div className="flex gap-2">
        <Input
          id={id} type="date" min={min} value={value}
          className="flex-1 [&::-webkit-calendar-picker-indicator]:hidden"
          aria-invalid={Boolean(errorId)} aria-describedby={errorId}
          onChange={(event) => onChange(event.target.value)}
        />
        <Button variant="outline" className="size-11 shrink-0 p-0" aria-label={pickerLabel}
          aria-haspopup="dialog" popoverTarget={id + '-calendar'}>
          <span aria-hidden="true" className="relative size-4 rounded-[3px] border-2 border-current before:absolute before:inset-x-0 before:top-0.5 before:border-t-2 after:absolute after:-top-1 after:left-0.5 after:h-1 after:w-2 after:border-x-2" />
        </Button>
        <Popover id={id + '-calendar'} ref={picker} role="dialog" aria-label={pickerLabel} className="w-[22rem] p-3">
          <BookingCalendar key={value + min} from={value} to="" minDate={min} label={pickerLabel}
            onSelect={(date) => { picker.current?.hidePopover(); onChange(date); }} />
        </Popover>
      </div>
    </div>
  );
}
