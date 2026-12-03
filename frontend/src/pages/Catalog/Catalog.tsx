import { useRef, useState } from 'react';
import { generatePath, Link, useLocation, useSearchParams } from 'react-router-dom';
import { FilterPanel } from '../../components/FilterPanel';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useCategories, useCatalog } from '../../hooks/useCatalog';
import airfryer from '../../assets/catalog-airfryer.svg';
import { paths } from '../../routes';
import { emptyFilters, filterParams, readFilters, type CatalogFilters } from './catalogFilters';

const pageSize = 6;
const resultsGrid = 'grid gap-3 sm:grid-cols-2 lg:gap-6 xl:grid-cols-3';
const cardFrame = 'flex min-w-0 flex-col gap-3 rounded-control border border-border bg-background p-4';
const currency = new Intl.NumberFormat('ru-RU', {
  style: 'currency', currency: 'RUB', minimumFractionDigits: 0,
});
const plural = new Intl.PluralRules('ru-RU');

function resultCount(total: number) {
  const form = plural.select(total);
  const noun = form === 'one' ? 'объявление' : form === 'few' ? 'объявления' : 'объявлений';
  return `Найдено ${total.toLocaleString('ru-RU')} ${noun}`;
}

export function Catalog() {
  const [params, setParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const search = params.get('q') ?? '';
  const filters = readFilters(params);
  const filterKey = filterParams(filters).toString();
  const categories = useCategories();
  const entry = useLocation().key;

  function catalogParams(nextSearch: string, nextFilters: CatalogFilters) {
    const next = filterParams(nextFilters);
    if (nextSearch) next.set('q', nextSearch);
    return next;
  }

  const query = catalogParams(search.trim(), filters);
  query.set('size', String(pageSize));
  const names = new Map(categories.status === 'ready' ? categories.data.map(({ id, name }) => [id, name]) : []);
  const activeFilterCount = filters.categories.length + Number(Boolean(filters.minPrice || filters.maxPrice)) +
    Number(Boolean(filters.from));
  const bookingDates = filters.from ? `?${new URLSearchParams({ from: filters.from, to: filters.to })}` : '';

  function changeSearch(value: string) {
    setParams(catalogParams(value, filters), { replace: true, preventScrollReset: true, flushSync: true });
  }

  function applyFilters(nextFilters: CatalogFilters) {
    const next = catalogParams(search, nextFilters);
    const changed = next.toString() !== params.toString();
    if (dialog.current?.open) dialog.current.close();
    else if (changed) resultsHeading.current?.focus();
    if (changed) setParams(next, { preventScrollReset: true });
  }

  return (
    <div className="mx-auto max-w-[1200px] pt-2">
      <section className="relative isolate mb-8 grid gap-4 before:absolute before:inset-x-[-16px] before:inset-y-[-16px] before:-z-10 before:rounded-2xl before:bg-hero md:mb-7 md:gap-2 md:pr-[clamp(9rem,22vw,17.5rem)] xl:before:inset-x-[-24px]">
        <div>
          <h1 className="text-[26px] leading-tight font-bold text-navy md:text-[32px]">Аренда оборудования</h1>
          <p className="mt-1 text-sm leading-5 text-navy md:text-base">Найдите технику для своих задач</p>
        </div>
        <div role="search" className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-2/3 rounded-full border-2 border-muted-foreground after:absolute after:top-2.5 after:left-2.5 after:h-1.5 after:w-0.5 after:-rotate-45 after:bg-muted-foreground" />
          <Input
            type="search" aria-label="Поиск по названию" placeholder="Какое оборудование ищете?"
            className="min-h-12 pl-12" value={search} onChange={(event) => changeSearch(event.target.value)}
          />
        </div>
        <img src={airfryer} width="117" height="93" alt="" className="pointer-events-none absolute top-1/2 right-3 hidden h-auto w-[117px] -translate-y-1/2 opacity-35 md:block xl:right-14 xl:w-[142px]" />
      </section>

      <Button
        variant="outline"
        className="mb-5 bg-background lg:hidden"
        aria-haspopup="dialog"
        onClick={() => { setFiltersOpen(true); dialog.current?.showModal(); }}
      >
        Фильтры{activeFilterCount > 0 && ` (${activeFilterCount})`}
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby="mobile-filters-title"
        className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-[330px] bg-background text-foreground shadow-xl backdrop:bg-navy/40"
        onClose={() => setFiltersOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
      >
        <div className="min-h-full p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 id="mobile-filters-title" className="text-xl font-bold text-navy">Фильтры</h2>
            <Button variant="ghost" aria-label="Закрыть фильтры" className="min-w-11 text-xl" onClick={() => dialog.current?.close()}>×</Button>
          </div>
          {filtersOpen && <FilterPanel applied={filters} categories={categories} onApply={applyFilters} onReset={() => applyFilters(emptyFilters)} />}
        </div>
      </dialog>

      <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside aria-label="Фильтры каталога" className="hidden lg:block">
          <FilterPanel key={filterKey} applied={filters} categories={categories} onApply={applyFilters} onReset={() => applyFilters(emptyFilters)} />
        </aside>

        <section className="min-w-0" aria-labelledby="catalog-results">
          <h2 id="catalog-results" tabIndex={-1} ref={resultsHeading} className="sr-only">Результаты поиска</h2>
          <CatalogResults key={entry} entry={entry} query={query.toString()} names={names} bookingDates={bookingDates}
            clearSearch={search ? () => changeSearch('') : undefined}
            clearFilters={activeFilterCount ? () => applyFilters(emptyFilters) : undefined} />
        </section>
      </div>
    </div>
  );
}

function CatalogResults({ entry, query, names, bookingDates, clearSearch, clearFilters }: {
  entry: string; query: string; names: Map<string, string>; bookingDates: string;
  clearSearch?: () => void; clearFilters?: () => void;
}) {
  const list = useCatalog(query, entry);
  const items = list.data?.items ?? [];
  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground" role="status">
        {!list.data && list.loading && 'Загружаем оборудование…'}
        {list.data && resultCount(list.data.total)}
      </p>
      {!list.data && list.loading && (
        <ul
          aria-hidden="true"
          data-testid="catalog-skeletons"
          className={`${resultsGrid} animate-[catalog-skeleton-in_120ms_ease-out_450ms_both] motion-reduce:animate-[catalog-skeleton-in_0ms_linear_450ms_both]`}
        >
          {Array.from({ length: pageSize }, (_, index) => (
            <li key={index} className={cardFrame}>
              <div>
                <div className="flex h-6 items-center"><div className="h-4 w-4/5 rounded bg-muted" /></div>
                <div className="mt-1 flex h-5 items-center"><div className="h-3 w-1/2 rounded bg-muted" /></div>
              </div>
              <div>
                <div className="flex h-6 items-center"><div className="h-4 w-2/5 rounded bg-muted" /></div>
                <div className="mt-1 flex h-5 items-center"><div className="h-3 w-1/3 rounded bg-muted" /></div>
              </div>
              <div className="h-11 rounded-control bg-muted" />
            </li>
          ))}
        </ul>
      )}
      {!list.data && list.failed && (
        <div className="grid justify-items-start gap-3 rounded-control border border-border p-5">
          <p role="alert" className="text-destructive">Не удалось загрузить каталог.</p>
          <Button onClick={list.retry}>Повторить</Button>
        </div>
      )}
      {list.data && items.length === 0 && (
        <div className="grid justify-items-start gap-3 rounded-control border border-border p-5">
          <p>Оборудование не найдено.</p>
          <div className="flex flex-wrap gap-x-4">
            {clearSearch && <Button variant="link" onClick={clearSearch}>Очистить поиск</Button>}
            {clearFilters && <Button variant="link" onClick={clearFilters}>Сбросить фильтры</Button>}
          </div>
        </div>
      )}
      {items.length > 0 && (
        <ul className={resultsGrid}>
          {items.map((item) => {
            const href = generatePath(paths.equipment, { id: item.id }) + bookingDates;
            const categoryName = names.get(item.category_id);
            return (
              <li key={item.id} className={`${cardFrame} wrap-anywhere`}>
                {item.images?.[0] && (
                  <img src={item.images[0].url} alt="" loading="lazy"
                    className="aspect-[4/3] w-full rounded-control bg-muted object-cover" />
                )}
                <div className="grow">
                  <Link to={href} className="block rounded-sm text-navy no-underline hover:underline">
                    <h3 className="font-semibold">{item.title}</h3>
                  </Link>
                  <p className="mt-1 h-5 truncate text-sm text-muted-foreground" title={categoryName}>
                    {categoryName ?? 'Категория'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold">{currency.format(Number(item.price_per_day))} / день</p>
                  <p className="mt-1 text-sm text-muted-foreground">Залог {currency.format(Number(item.deposit))}</p>
                </div>
                <Button asChild variant="secondary" className="text-navy">
                  <Link
                    aria-label={`Подробнее: ${item.title}`}
                    to={href}
                  >
                    Подробнее
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {list.hasMore && <div ref={list.sentinel} className="h-px" aria-hidden="true" />}
      {list.data && list.loading && <p role="status">Загружаем ещё объявления…</p>}
      {list.data && list.failed && (
        <div>
          <p role="alert">Не удалось загрузить ещё объявления.</p>
          <Button onClick={list.retry}>Повторить</Button>
        </div>
      )}
    </>
  );
}
