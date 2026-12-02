import { useRef, useState } from 'react';
import { generatePath, Link, useLocation } from 'react-router-dom';
import { ownerEquipmentClient } from '../../api/client';
import type { Equipment } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../hooks/useAuth';
import { loadCategories } from '../../hooks/useCatalog';
import { useResource } from '../../hooks/useResource';
import { paths } from '../../routes';
import { bookingMoney } from '../BookingDetail/bookingPresentation';
import { EquipmentFeedback } from './EquipmentFeedback';

const columns = 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)]';
const titleClass = 'text-[26px] font-bold text-navy md:text-[32px]';

export function MyEquipment() {
  const { session } = useAuth();
  const list = useResource(ownerEquipmentClient.list, session?.id ?? '');
  const categories = useResource(loadCategories, '');
  const { state } = useLocation();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const status = list.status === 'ready' ? list.data.status : list.status;
  const items = list.status === 'ready' && list.data.status === 'ok' ? list.data.data : [];
  const confirmation = notice || (state?.saved === 'create' ? 'Объявление опубликовано.' :
    state?.saved === 'edit' ? 'Изменения сохранены.' : '');

  async function changeVisibility(item: Equipment) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(false);
    setNotice('');
    try {
      await ownerEquipmentClient.save(item.id, { is_active: !item.is_active });
      setNotice(item.is_active ? 'Объявление скрыто.' : 'Объявление снова в каталоге.');
    } catch {
      setError(true);
    } finally {
      if (document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
      list.retry();
      pendingRef.current = false;
      setPending(false);
    }
  }

  return (
    <section className="mx-auto max-w-[1200px]" aria-labelledby="my-equipment-title">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 id="my-equipment-title" ref={heading} tabIndex={-1} className={titleClass}>Мои объявления</h1>
        <Button asChild><Link to={paths.newEquipment}>Добавить объявление</Link></Button>
      </div>
      {pending && <p role="status" className="mb-4">Сохраняем видимость…</p>}
      {error ? <p role="alert" className="mb-4 text-destructive">Не удалось подтвердить изменение видимости. Проверяем состояние объявления.</p> :
        !pending && confirmation && <p role="status" className="mb-4 rounded-control bg-muted p-3 text-navy">{confirmation}</p>}
      {status !== 'ok' ? <EquipmentFeedback status={status} retry={list.retry} /> : items.length === 0 ? (
        <p role="status" className="rounded-control border border-border p-4">У вас пока нет объявлений.</p>
      ) : (
        <div className="lg:overflow-hidden lg:rounded-control lg:border lg:border-border">
          {categories.status === 'error' && <EquipmentFeedback status="error" retry={categories.retry} />}
          <div aria-hidden="true" className={'hidden gap-4 bg-muted px-6 py-3 text-sm font-semibold text-navy lg:grid ' + columns}>
            <span>Оборудование</span><span>Цена за день</span><span>Залог</span><span>Статус</span><span>Действия</span>
          </div>
          <ul aria-label="Объявления" className="grid gap-3 lg:gap-0">
            {items.map((item) => (
              <li key={item.id} className="rounded-control border border-border bg-background p-4 lg:rounded-none lg:border-x-0 lg:border-b-0 lg:px-6">
                <div className={'grid items-center gap-3 lg:gap-4 ' + columns}>
                  <div className="min-w-0">
                    <h2 className="font-semibold wrap-anywhere">{item.title}</h2>
                    {categories.status === 'ready' && (
                      <p className="text-sm text-muted-foreground wrap-anywhere">
                        {categories.data.find((category) => category.id === item.category_id)?.name ?? 'Категория недоступна'}
                      </p>
                    )}
                  </div>
                  <p className="text-sm wrap-anywhere"><span className="lg:sr-only">Цена за день </span>{bookingMoney(item.price_per_day)}</p>
                  <p className="text-sm wrap-anywhere"><span className="lg:sr-only">Залог </span>{bookingMoney(item.deposit)}</p>
                  <span className={'w-fit max-w-full rounded-full px-3 py-1 text-sm font-semibold wrap-anywhere ' +
                    (item.is_active ? 'bg-muted text-navy' : 'bg-gray-100 text-gray-700')}>
                    {item.is_active ? 'Опубликовано' : 'Скрыто'}
                  </span>
                  <div className="grid gap-2 lg:flex lg:flex-wrap">
                    <Button asChild>
                      <Link to={generatePath(paths.editEquipment, { id: encodeURIComponent(item.id) })}>Редактировать</Link>
                    </Button>
                    <Button variant="outline" disabled={pending}
                      onClick={() => void changeVisibility(item)}>
                      {item.is_active ? 'Скрыть' : 'Показать в каталоге'}
                    </Button>
                  </div>
                </div>
                {!item.is_active && <p className="mt-3 rounded-control bg-muted p-3 text-sm">
                  Объявление скрыто из каталога. Существующие заявки остаются в силе.
                </p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
