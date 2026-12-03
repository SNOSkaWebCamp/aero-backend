import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { adminClient } from '../../api/client';
import { isUserRole, roleLabels, type AdminStats, type AdminUser } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { useResource } from '../../hooks/useResource';
import { AdminData, AdminNotice, useAdminAction } from './AdminFeedback';

const heading = 'mb-5 text-[26px] font-bold text-navy md:text-[32px]';
const list = 'divide-y divide-border rounded-control border border-border [&>li]:p-4';
const item = 'grid min-w-0 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]';
const selectClass = 'min-h-11 min-w-0 rounded-control border border-input bg-background px-3 text-base md:text-sm';
const statsLabels = {
  users: 'Пользователи',
  categories: 'Категории',
  equipment: 'Объявления',
  bookings: 'Все заявки',
} satisfies Record<keyof AdminStats, string>;

export function AdminOverview() {
  const stats = useResource(adminClient.stats, '');
  return (
    <section>
      <h1 className={heading}>Админ-панель</h1>
      <AdminData resource={stats}>{(counts) => (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {(Object.keys(statsLabels) as Array<keyof AdminStats>).map((key) => (
            <div key={key} className="grid gap-2 rounded-control border border-ring/15 bg-muted p-4 md:p-5">
              <dt className="text-sm font-medium wrap-anywhere text-navy">{statsLabels[key]}</dt>
              <dd className="text-3xl font-semibold tabular-nums text-navy">{counts[key].toLocaleString('ru-RU')}</dd>
            </div>
          ))}
        </dl>
      )}</AdminData>
    </section>
  );
}

function UserRoleRow({ user, self, action }: {
  user: AdminUser;
  self: boolean;
  action: ReturnType<typeof useAdminAction>;
}) {
  const [role, setRole] = useState(user.role.role_name);
  return (
    <li className={item}>
      <div className="min-w-0 wrap-anywhere">
        <p className="font-semibold text-navy">{user.full_name}</p>
        <p className="text-sm text-muted-foreground">{user.email}</p>
      </div>
      {self ? <p className="text-sm text-navy">Администратор · вы</p> : (
        <form className="flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (role !== user.role.role_name) void action.run(() => adminClient.updateRole(user.id, role), 'Роль изменена.');
        }}>
          <select aria-label={`Роль пользователя ${user.email}`} className={selectClass} value={role}
            disabled={action.pending} onChange={(event) => {
              const value = event.target.value;
              if (isUserRole(value)) setRole(value);
            }}>
            {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <Button type="submit" variant="outline" disabled={action.pending || role === user.role.role_name}>
            Сохранить роль
          </Button>
        </form>
      )}
    </li>
  );
}

export function AdminUsers() {
  const { session } = useAuth();
  const users = useResource(adminClient.users, '');
  const action = useAdminAction(users.retry);
  return (
    <section>
      <h1 className={heading}>Пользователи</h1>
      <AdminNotice notice={action.notice} />
      <AdminData resource={users}>{(rows) => rows.length === 0 ? <p>Пользователей пока нет.</p> : (
        <ul className={list}>
          {rows.map((user) => <UserRoleRow key={user.id} user={user} self={session?.id === user.id} action={action} />)}
        </ul>
      )}</AdminData>
    </section>
  );
}

export function AdminCategories() {
  const categories = useResource(adminClient.categories, '');
  const action = useAdminAction(categories.retry);
  const [name, setName] = useState('');

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 2) return;
    if (await action.run(() => adminClient.createCategory(trimmed), 'Категория добавлена.')) setName('');
  }

  return (
    <section>
      <h1 className={heading}>Категории</h1>
      <form className="mb-5 grid gap-2 rounded-control border border-border bg-muted p-4" onSubmit={create}>
        <label className="text-sm font-semibold text-navy" htmlFor="category-name">Название новой категории</label>
        <div className="flex flex-wrap gap-2">
          <Input id="category-name" value={name} onChange={(event) => setName(event.target.value)} minLength={2}
            maxLength={100} required readOnly={action.pending} className="flex-1 basis-52 sm:max-w-sm" />
          <Button type="submit" disabled={action.pending || name.trim().length < 2}>Добавить категорию</Button>
        </div>
      </form>
      <AdminNotice notice={action.notice} />
      <AdminData resource={categories}>{(rows) => rows.length === 0 ? <p>Категорий пока нет.</p> : (
        <ul className={list}>
          {rows.map((category) => (
            <li key={category.id} className={item}>
              <p className="font-medium wrap-anywhere text-navy">{category.name}</p>
              <Button variant="outline" className="justify-self-start text-destructive" disabled={action.pending}
                aria-label={`Удалить категорию «${category.name}»`}
                onClick={() => {
                  if (window.confirm(`Удалить категорию «${category.name}»?`)) {
                    void action.run(() => adminClient.deleteCategory(category.id), 'Категория удалена.');
                  }
                }}>
                Удалить
              </Button>
            </li>
          ))}
        </ul>
      )}</AdminData>
    </section>
  );
}

export function AdminEquipment() {
  const [params, setParams] = useSearchParams();
  const requestedPage = Number(params.get('page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const equipment = useResource(adminClient.equipment, String(page));
  const action = useAdminAction(equipment.retry);

  return (
    <section>
      <h1 className={heading}>Объявления</h1>
      <AdminNotice notice={action.notice} />
      <AdminData resource={equipment}>{({ items, total, size }) => {
        const lastPage = Math.max(1, Math.ceil(total / size));
        return (
          <>
            {items.length > 0 ? (
              <ul className={list}>
                {items.map((listing) => (
                  <li key={listing.id} className={item}>
                    <div className="min-w-0 wrap-anywhere">
                      <p className="font-medium text-navy">{listing.title}</p>
                      <p className="text-sm text-muted-foreground">{listing.is_active ? 'В каталоге' : 'Скрыто'}</p>
                    </div>
                    <Button variant="outline" className="justify-self-start" disabled={action.pending}
                      aria-label={`${listing.is_active ? 'Скрыть' : 'Показать'} объявление «${listing.title}»`}
                      onClick={() => void action.run(
                        () => adminClient.setEquipmentVisibility(listing.id, !listing.is_active),
                        listing.is_active ? 'Объявление скрыто.' : 'Объявление опубликовано.',
                      )}>
                      {listing.is_active ? 'Скрыть' : 'Показать'}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : <p>{total === 0 ? 'Объявлений пока нет.' : 'На этой странице нет объявлений.'}</p>}
            {(lastPage > 1 || page > lastPage) && (
              <nav aria-label="Страницы объявлений" className="mt-4 flex flex-wrap items-center gap-2">
                {page > lastPage ? (
                  <Button asChild variant="outline"><Link to={`?page=${lastPage}`}>На последнюю страницу</Link></Button>
                ) : (
                  <>
                    <Button variant="outline" disabled={page === 1 || action.pending}
                      onClick={() => setParams({ page: String(page - 1) })}>Назад</Button>
                    <span className="px-2 text-sm">{page} из {lastPage}</span>
                    <Button variant="outline" disabled={page === lastPage || action.pending}
                      onClick={() => setParams({ page: String(page + 1) })}>Дальше</Button>
                  </>
                )}
              </nav>
            )}
          </>
        );
      }}</AdminData>
    </section>
  );
}
