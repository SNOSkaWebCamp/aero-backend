import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { bookingClient, catalogClient } from '../../api/client';
import type { BookingReceipt, BookingResult, BusyDateRange, Equipment } from '../../api/types';
import { BookingCalendar, overlaps } from '../../components/BookingCalendar';
import { Button } from '../../components/ui/Button';
import { dateTime, localToday, maxRentalDays, rentalDays } from '../../dates';
import { useAuth } from '../../hooks/useAuth';
import { loadCategories } from '../../hooks/useCatalog';
import { useResource } from '../../hooks/useResource';
import { authLink, paths } from '../../routes';
import { bookingPeriod } from '../BookingDetail/bookingPresentation';
import { EquipmentGallery } from './EquipmentGallery';

const currency = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', minimumFractionDigits: 0 });
const plural = new Intl.PluralRules('ru-RU');

function duration(days: number) {
  const form = plural.select(days);
  return `${days} ${form === 'one' ? 'день' : form === 'few' ? 'дня' : 'дней'}`;
}

function BookingConfirmation({ title, booking }: { title: string; booking: BookingReceipt }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return (
    <section aria-labelledby="confirmation-title" className="mx-auto w-full max-w-[588px] rounded-control border border-border p-[18px] pt-8 md:mt-11 md:p-8">
      <div className="text-center">
        <div aria-hidden="true" className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-muted">
          <span className="block h-3 w-5 -translate-y-[2px] -rotate-45 border-b-[2.5px] border-l-[2.5px] border-primary" />
        </div>
        <h1 ref={heading} tabIndex={-1} id="confirmation-title" className="text-[26px] font-bold text-navy md:text-[32px]">Заявка отправлена</h1>
        <p className="mt-2">На ответ владельца отводится до 24 часов.</p>
        <p className="mt-1 text-sm text-muted-foreground">Даты зарезервированы на время рассмотрения заявки.</p>
      </div>
      <div className="mt-6 rounded-control border border-border p-4 sm:p-6">
        <h2 className="text-xl font-semibold wrap-anywhere text-navy">{title}</h2>
        <dl className="mt-4 grid gap-3">
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt>Даты аренды</dt>
            <dd>{bookingPeriod(booking)}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 border-t border-border pt-3">
            <dt>Стоимость аренды</dt><dd className="font-semibold">{currency.format(Number(booking.total_price))}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-x-4">
            <dt>Залог</dt><dd>{currency.format(Number(booking.deposit_amount))}</dd>
          </div>
        </dl>
      </div>
      <Button asChild className="mt-6 w-full"><Link to={paths.bookings}>Мои заявки</Link></Button>
    </section>
  );
}

function dateError(from: string, to: string, busy: BusyDateRange[]) {
  if (!from && !to) return '';
  if (!Number.isFinite(dateTime(from)) || (to && !Number.isFinite(dateTime(to)))) return 'Укажите корректные даты.';
  if (from < localToday()) return 'Начало периода должно быть сегодня или позже.';
  if (to && to < from) return 'Дата окончания должна быть не раньше даты начала.';
  if (to && rentalDays(from, to) > maxRentalDays) return 'Выберите период до 14 дней включительно.';
  if (overlaps(from, to || from, busy)) return 'В выбранном периоде есть занятые дни.';
  return '';
}

const bookingErrors = {
  busy: 'Эти даты уже заняты. Выберите другой период.',
  invalid: 'Сервер отклонил заявку. Проверьте данные бронирования.',
  unavailable: 'Объявление больше недоступно.',
  own: 'Своё оборудование нельзя забронировать.',
  forbidden: 'Для этого аккаунта бронирование недоступно.',
  unauthorized: 'Сессия истекла. Проверьте вход, чтобы продолжить.',
};

function BookingDates({ item, busy, onCreated }: {
  item: Equipment;
  busy: BusyDateRange[];
  onCreated: (booking: BookingReceipt) => void;
}) {
  const { session, sessionStatus, retrySession } = useAuth();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const invalid = dateError(from, to, busy);
  const [rejected, setRejected] = useState('');
  const days = from && to && !invalid ? rentalDays(from, to) : 0;
  const own = session?.id === item.owner_id;
  const canBook = sessionStatus === 'ready' && session?.role === 'renter' && !own;
  const attemptKey = `aero.booking.pending:${session?.id}:${item.id}`;
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [uncertain, setUncertain] = useState(() => canBook && sessionStorage.getItem(attemptKey) !== null);
  const [error, setError] = useState<{ status: Exclude<BookingResult['status'], 'created'>; from: string; to: string }>();
  const bookingError = error && ((error.status !== 'busy' && error.status !== 'invalid') ||
    (error.from === from && error.to === to)) ? error.status : undefined;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canBook || !session || !days || dateError(from, to, busy) || submitting.current || uncertain || bookingError) return;

    submitting.current = true;
    setPending(true);
    try {
      // Keep the guard if the page closes or the server's response never arrives.
      sessionStorage.setItem(attemptKey, '1');
      const result = await bookingClient.create({ equipment_id: item.id, start_date: from, end_date: to }, session.id);
      sessionStorage.removeItem(attemptKey);
      if (result.status === 'created') onCreated(result.booking);
      else setError({ status: result.status, from, to });
    } catch {
      setUncertain(true);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function updateDates(start: string, end = '') {
    for (const [key, value] of [['from', start], ['to', end]]) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    navigate({ pathname, search: params.toString(), hash }, { replace: true, preventScrollReset: true });
  }

  function selectDay(day: string) {
    const start = from && !to && !invalid && day >= from ? from : '';
    const error = start ? dateError(start, day, busy) : '';
    setRejected(error);
    if (!error) updateDates(start || day, start ? day : '');
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={pending || uncertain} aria-label="Период аренды" className="min-w-0">
        <BookingCalendar from={invalid ? '' : from} to={invalid ? '' : to} busy={busy} onSelect={selectDay} />
      </fieldset>
      <p className="mt-2 text-sm text-muted-foreground">
        {from && !to && !invalid ? 'Выберите последний день. Для аренды на день выберите ту же дату.' : 'Выберите первый и последний день аренды.'}
      </p>
      {(rejected || invalid) && <p role="alert" className="text-sm text-destructive">{rejected || invalid}</p>}
      <div className="mt-3 border-t border-border pt-3" aria-live="polite">
        {days > 0 ? (
          <>
            <p className="flex flex-wrap justify-between gap-x-2 text-sm"><span>{from} — {to}</span><span>{duration(days)}</span></p>
            <dl className="mt-2 flex flex-wrap justify-between gap-x-2 font-semibold">
              <dt>Стоимость аренды</dt><dd>{currency.format(Math.round(Number(item.price_per_day) * 100) * days / 100)}</dd>
            </dl>
          </>
        ) : from && !invalid && <p className="text-sm">Начало аренды: {from}</p>}
        <dl className="mt-2 flex justify-between gap-2 text-sm">
          <dt>Залог</dt><dd>{currency.format(Number(item.deposit))}</dd>
        </dl>
      </div>
      {sessionStatus === 'checking' && <p className="mt-3 text-sm text-muted-foreground" role="status">Проверяем сессию…</p>}
      {sessionStatus === 'ready' && !session && (
        <Button asChild={days > 0} disabled={!days} className="mt-4 w-full">
          {days ? <Link to={authLink(paths.login, pathname + search + '#booking')}>Войти для бронирования</Link> : 'Войти для бронирования'}
        </Button>
      )}
      {(own || session?.role === 'owner') && <p className="mt-3 text-sm text-muted-foreground">
        {own ? bookingErrors.own : 'Бронирование доступно аккаунту арендатора.'}
      </p>}
      {bookingError && <p role="alert" className="mt-3 text-sm text-destructive">{bookingErrors[bookingError]}</p>}
      {uncertain && (
        <div className="mt-3 text-sm">
          <p role="alert">Не удалось узнать результат отправки. Заявка могла быть создана. Повторная отправка заблокирована.</p>
          <Link to={paths.bookings} className="inline-flex min-h-11 items-center text-navy underline">Перейти в «Мои заявки»</Link>
        </div>
      )}
      {sessionStatus === 'unavailable' && <p role="alert" className="mt-3 text-sm">Не удалось проверить сессию.</p>}
      {(sessionStatus === 'unavailable' || bookingError === 'unauthorized') && (
        <Button type="button" variant="link" className="mt-3 w-full" onClick={() => { setError(undefined); retrySession(); }}>
          Проверить сессию
        </Button>
      )}
      {canBook && !uncertain && (
        <Button type="submit" disabled={!days || pending || Boolean(bookingError)} aria-busy={pending} className="mt-4 w-full">
          {pending ? 'Отправляем заявку…' : 'Отправить заявку'}
        </Button>
      )}
      {pending && <span role="status" className="sr-only">Отправляем заявку…</span>}
      <p className="mt-3 text-center text-xs text-muted-foreground">Оплата и залог передаются владельцу</p>
    </form>
  );
}

const backToCatalog = (
  <Link to={paths.catalog} className="inline-flex min-h-11 items-center text-sm text-navy">← Назад в каталог</Link>
);

function EquipmentContent({ item }: { item: Equipment }) {
  const { session } = useAuth();
  const bookingSection = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  const busy = useResource(catalogClient.busyRanges, item.id);
  const categories = useResource(loadCategories, '');
  const category = categories.status === 'ready' && categories.data.find(({ id }) => id === item.category_id);
  const [booking, setBooking] = useState<BookingReceipt>();

  useEffect(() => {
    if (hash === '#booking') {
      bookingSection.current?.focus({ preventScroll: true });
    }
  }, [hash]);

  useEffect(() => {
    if (hash === '#booking' && busy.status === 'ready') bookingSection.current?.scrollIntoView();
  }, [hash, busy.status]);

  if (booking && booking.renter_id === session?.id) return <BookingConfirmation title={item.title} booking={booking} />;

  return (
    <>
      {backToCatalog}
      <div className="mt-5 grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_clamp(358px,32vw,384px)]">
        <article className="min-w-0 wrap-anywhere">
          {category && <p className="mb-1 text-sm text-muted-foreground">{category.name}</p>}
          <h1 className="text-[26px] leading-tight font-bold text-navy md:text-[32px]">{item.title}</h1>
          <EquipmentGallery key={item.id} title={item.title} images={item.images ?? []} />
          <h2 className="mt-6 text-xl font-semibold text-navy">Описание</h2>
          <p className="mt-2 whitespace-pre-wrap">{item.description?.trim() || 'Описание не указано.'}</p>
          <h2 className="mt-6 text-xl font-semibold text-navy">Владелец</h2>
          <p className="mt-2">{session?.id === item.owner_id ? session.name : 'Имя владельца не указано.'}</p>
        </article>

        <section ref={bookingSection} id="booking" tabIndex={-1} aria-labelledby="booking-title" className="min-w-0 scroll-mt-4 rounded-control border border-border p-4 lg:p-6">
          <h2 id="booking-title" className="text-xl font-semibold text-navy">Бронирование</h2>
          <p className="mt-2 border-b border-border pb-3 text-2xl font-bold text-navy">{currency.format(Number(item.price_per_day))} / день</p>
          {busy.status === 'ready' ? <BookingDates key={session?.id} item={item} busy={busy.data} onCreated={setBooking} /> : (
            <>
              <p className="mt-3 text-sm">Залог {currency.format(Number(item.deposit))}</p>
              {busy.status === 'loading' ? <p className="mt-2 text-sm" role="status">Загружаем доступность…</p> : (
                <div className="mt-2 text-sm">
                  <p role="alert">Не удалось загрузить занятые даты.</p>
                  <Button variant="link" onClick={busy.retry}>Повторить загрузку дат</Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}

export function EquipmentDetail() {
  const { id = '' } = useParams();
  const detail = useResource(catalogClient.detail, id);

  return (
    <div className="mx-auto max-w-[1200px]">
      {(detail.status !== 'ready' || !detail.data) && backToCatalog}
      {detail.status === 'loading' && <p role="status">Загружаем оборудование…</p>}
      {detail.status === 'error' && (
        <div>
          <p role="alert">Не удалось загрузить карточку оборудования.</p>
          <Button variant="link" onClick={detail.retry}>Повторить загрузку карточки</Button>
        </div>
      )}
      {detail.status === 'ready' && (detail.data
        ? <EquipmentContent item={detail.data} key={id} />
        : <h1 className="mt-4 text-2xl font-bold text-navy">Оборудование не найдено</h1>)}
    </div>
  );
}
