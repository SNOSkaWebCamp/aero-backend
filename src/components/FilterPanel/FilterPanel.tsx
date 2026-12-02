import { useId, useState, type FormEvent } from 'react';
import type { useCatalog } from '../../hooks/useCatalog';
import { dateTime, localToday } from '../../dates';
import { emptyFilters, validateFilters, type CatalogFilters } from '../../pages/Catalog/catalogFilters';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { FilterDateField } from './FilterDateField';

interface FilterPanelProps {
  applied: CatalogFilters;
  categories: ReturnType<typeof useCatalog>['categories'];
  onApply: (filters: CatalogFilters) => void;
  onReset: () => void;
}

function priceStepMinimum(value: string) {
  // Native number controls step from min, including when the value has cents.
  const cents = /^\d+\.(\d{1,2})$/.exec(value)?.[1];
  return cents ? '0.' + cents : '0';
}

export function FilterPanel({ applied, categories, onApply, onReset }: FilterPanelProps) {
  const [draft, setDraft] = useState(applied);
  const [submitted, setSubmitted] = useState(false);
  const errors: Partial<ReturnType<typeof validateFilters>> = submitted ? validateFilters(draft) : {};
  const priceErrorId = useId();
  const periodErrorId = useId();
  const today = localToday();
  const endMin = Number.isFinite(dateTime(draft.from)) && draft.from > today ? draft.from : today;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const { price, period } = validateFilters(draft);
    if (!price && !period) onApply(draft);
  }

  return (
    <form className="grid gap-6 text-sm" noValidate onSubmit={submit}>
      <fieldset className="min-w-0">
        <legend className="mb-2 text-base font-semibold">Категория</legend>
        {categories.status === 'loading' && <p role="status" className="text-muted-foreground">Загружаем категории…</p>}
        {categories.status === 'error' && (
          <>
            <p role="alert" className="text-destructive">Не удалось загрузить категории.</p>
            <Button variant="link" onClick={categories.retry}>Повторить загрузку категорий</Button>
          </>
        )}
        {categories.status === 'ready' && categories.data.length === 0 && (
          <p className="text-muted-foreground">Категорий пока нет.</p>
        )}
        {categories.status === 'ready' && categories.data.map(({ id, name }) => {
          const value = String(id);
          const checked = draft.categories.includes(value);
          return (
            <label key={id} className="flex min-h-9 cursor-pointer items-center gap-2.5 wrap-anywhere">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={checked}
                onChange={(event) => setDraft({
                  ...draft,
                  categories: event.target.checked
                    ? [...draft.categories, value]
                    : draft.categories.filter((category) => category !== value),
                })}
              />
              {name}
            </label>
          );
        })}
      </fieldset>

      <fieldset className="min-w-0">
        <legend className="mb-3 text-base font-semibold">Цена за день</legend>
        <div className="grid grid-cols-2 gap-3">
          <Input
            aria-label="Цена от, ₽" placeholder="От, ₽" type="number" min={priceStepMinimum(draft.minPrice)} step="1"
            aria-invalid={Boolean(errors.price)} aria-describedby={errors.price ? priceErrorId : undefined}
            value={draft.minPrice} onChange={(event) => setDraft({ ...draft, minPrice: event.target.value })}
          />
          <Input
            aria-label="Цена до, ₽" placeholder="До, ₽" type="number" min={priceStepMinimum(draft.maxPrice)} step="1"
            aria-invalid={Boolean(errors.price)} aria-describedby={errors.price ? priceErrorId : undefined}
            value={draft.maxPrice} onChange={(event) => setDraft({ ...draft, maxPrice: event.target.value })}
          />
        </div>
        {errors.price && <p className="mt-2 text-destructive" id={priceErrorId} role="alert">{errors.price}</p>}
      </fieldset>

      <div className="grid gap-2">
        <fieldset className="grid min-w-0 gap-3">
          <legend className="mb-3 text-base font-semibold">Доступность</legend>
          <FilterDateField label="Дата начала" pickerLabel="Выбрать дату начала"
            min={today} value={draft.from} errorId={errors.period ? periodErrorId : undefined}
            onChange={(from) => setDraft({ ...draft, from })} />
          <FilterDateField label="Дата окончания" pickerLabel="Выбрать дату окончания"
            min={endMin} value={draft.to} errorId={errors.period ? periodErrorId : undefined}
            onChange={(to) => setDraft({ ...draft, to })} />
          {errors.period && <p className="text-destructive" id={periodErrorId} role="alert">{errors.period}</p>}
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:flex-col lg:items-start">
          <Button
            variant="link"
            onClick={() => { setDraft(emptyFilters); setSubmitted(false); onReset(); }}
          >
            Сбросить фильтры
          </Button>
          <Button type="submit">Применить</Button>
        </div>
      </div>
    </form>
  );
}
