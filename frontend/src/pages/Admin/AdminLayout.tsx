import { NavLink, Outlet } from 'react-router-dom';
import { paths } from '../../routes';

const sections = [
  [paths.admin, 'Обзор'],
  [paths.adminUsers, 'Пользователи'],
  [paths.adminCategories, 'Категории'],
  [paths.adminEquipment, 'Объявления'],
  [paths.adminDisputes, 'Споры'],
] as const;

export function AdminLayout() {
  return (
    <div className="mx-auto grid max-w-[1200px] gap-5 md:gap-7">
      <nav aria-label="Админ-панель" className="flex flex-wrap gap-1.5 rounded-control bg-muted p-2">
        {sections.map(([path, label]) => (
          <NavLink key={path} to={path} end={path !== paths.adminDisputes}
            className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-navy hover:bg-background aria-[current=page]:bg-navy aria-[current=page]:text-white">
            {label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
