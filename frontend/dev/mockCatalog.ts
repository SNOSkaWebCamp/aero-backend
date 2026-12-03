import type { Plugin } from 'vite';
import type { BusyDateRange, Category, Equipment, EquipmentPage } from '../src/api/types';

export const mockCategories: Category[] = [
  { id: '10000000-0000-4000-8000-000000000001', name: 'Электроинструменты', slug: 'power-tools' },
  { id: '10000000-0000-4000-8000-000000000002', name: 'Строительная техника', slug: 'construction' },
  { id: '10000000-0000-4000-8000-000000000003', name: 'Садовая техника', slug: 'garden' },
  { id: '10000000-0000-4000-8000-000000000004', name: 'Генераторы', slug: 'generators' },
  { id: '10000000-0000-4000-8000-000000000005', name: 'Другое', slug: 'other' },
];

const examples = [
  ['Перфоратор Bosch Professional', 1, '2500.00', '10000.00'],
  ['Виброплита Champion', 2, '3400.00', '15000.00'],
  ['Генератор Honda EU22i', 4, '1900.00', '8000.00'],
  ['Шуруповёрт Makita', 1, '750.50', '2000.00'],
  ['Газонокосилка Husqvarna', 3, '1600.00', '4500.00'],
  ['Строительный пылесос Kärcher', 5, '1200.00', '3500.00'],
  ['Бетономешалка Вихрь', 2, '2200.00', '6000.00'],
  ['Триммер Stihl', 3, '900.00', '2500.00'],
  ['Инверторный генератор Fubag', 4, '1400.00', '5000.00'],
  ['Лестница-трансформер', 5, '700.00', '0.00'],
  ['Шлифмашина Bosch', 1, '850.00', '3000.00'],
  ['Тепловая пушка Ballu', 5, '1100.00', '2000.00'],
  ['Мотобур Huter', 3, '1300.00', '4000.00'],
  ['Скрытый перфоратор Makita', 1, '600.00', '0.00'],
] as const;

export const mockEquipment: Equipment[] = examples.map(([title, category_id, price_per_day, deposit], index) => ({
  id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
  owner_id: '00000000-0000-4000-8000-000000000099',
  title,
  description: index === 0 ? 'Перфоратор для сверления бетона и кирпича. Подходит для монтажных и ремонтных работ.' : null,
  category_id: mockCategories[category_id - 1].id,
  images: [],
  price_per_day,
  deposit,
  is_active: index < examples.length - 1,
  created_at: '2026-11-30T00:00:00Z',
}));

function dateFromToday(offset: number) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export const mockBusyRange: BusyDateRange = { start_date: dateFromToday(2), end_date: dateFromToday(4) };

export function mockBusyRanges(id: string): BusyDateRange[] {
  return id === mockEquipment[0].id ? [mockBusyRange] : [];
}

export function mockEquipmentList(params: URLSearchParams): EquipmentPage {
  const q = (params.get('q') ?? '').toLocaleLowerCase('ru-RU');
  const categories = params.getAll('category_id');
  const min = Number(params.get('min_price') ?? '0');
  const max = Number(params.get('max_price') ?? 'Infinity');
  const from = params.get('start_date');
  const to = params.get('end_date');
  const page = Number(params.get('page') ?? '1');
  const size = Number(params.get('size') ?? '6');
  const matches = mockEquipment.filter((item) =>
    item.is_active &&
    item.title.toLocaleLowerCase('ru-RU').includes(q) &&
    (!categories.length || categories.includes(String(item.category_id))) &&
    Number(item.price_per_day) >= min && Number(item.price_per_day) <= max &&
    !(item.id === mockEquipment[0].id && from && to &&
      from <= mockBusyRange.end_date && to >= mockBusyRange.start_date),
  );
  return { items: matches.slice((page - 1) * size, page * size), total: matches.length, page, size };
}

export function mockCatalog(): Plugin {
  return {
    name: 'aero-mock-catalog',
    configureServer({ middlewares }) {
      middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (req.method !== 'GET') return next();
        const detail = /^\/api\/equipment\/([^/]+)(\/busy-ranges)?$/.exec(url.pathname);
        let body;
        if (url.pathname === '/api/categories') body = mockCategories;
        else if (url.pathname === '/api/equipment') body = mockEquipmentList(url.searchParams);
        else if (detail) {
          const item = mockEquipment.find(({ id, is_active }) => is_active && id === detail[1]);
          body = item ? (detail[2] ? mockBusyRanges(item.id) : item) : null;
        } else return next();
        res.writeHead(body === null ? 404 : 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      });
    },
  };
}
