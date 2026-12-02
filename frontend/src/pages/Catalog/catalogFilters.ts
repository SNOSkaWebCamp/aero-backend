import { isCategoryId } from '../../api/types';
import { dateTime, localToday, maxRentalDays, rentalDays } from '../../dates';

export interface CatalogFilters {
  categories: string[];
  minPrice: string;
  maxPrice: string;
  from: string;
  to: string;
}

export const emptyFilters: CatalogFilters = { categories: [], minPrice: '', maxPrice: '', from: '', to: '' };

function isPrice(value: string) {
  return value === '' || /^\d{1,8}(\.\d{1,2})?$/.test(value);
}

function priceError({ minPrice, maxPrice }: CatalogFilters) {
  if (!isPrice(minPrice) || !isPrice(maxPrice)) return 'Укажите сумму в рублях. Например, 500.';
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) {
    return 'Цена «от» не может быть выше цены «до».';
  }
}

function periodError({ from, to }: CatalogFilters) {
  if (!from && !to) return;
  if (!Number.isFinite(dateTime(from)) || !Number.isFinite(dateTime(to))) return 'Выберите дату начала и дату окончания аренды.';
  if (from < localToday()) return 'Выберите сегодня или более позднюю дату.';
  if (to < from) return 'Выберите дату окончания не раньше даты начала.';
  if (rentalDays(from, to) > maxRentalDays) return 'Выберите период не дольше 14 дней.';
}

export function validateFilters(filters: CatalogFilters) {
  return { price: priceError(filters), period: periodError(filters) };
}

export function readFilters(params: URLSearchParams): CatalogFilters {
  const filters = {
    categories: [...new Set(params.getAll('category_id').filter((id) => isCategoryId(id) || (/^\d+$/.test(id) && isCategoryId(Number(id)))))].sort(),
    minPrice: params.get('min_price') ?? '',
    maxPrice: params.get('max_price') ?? '',
    from: params.get('start_date') ?? '',
    to: params.get('end_date') ?? '',
  };
  const errors = validateFilters(filters);
  return {
    ...filters,
    ...(errors.price && { minPrice: '', maxPrice: '' }),
    ...(errors.period && { from: '', to: '' }),
  };
}

export function filterParams(filters: CatalogFilters) {
  const params = new URLSearchParams();
  for (const id of [...filters.categories].sort()) params.append('category_id', id);
  if (filters.minPrice) params.set('min_price', filters.minPrice);
  if (filters.maxPrice) params.set('max_price', filters.maxPrice);
  if (filters.from && filters.to) {
    params.set('start_date', filters.from);
    params.set('end_date', filters.to);
  }
  return params;
}
