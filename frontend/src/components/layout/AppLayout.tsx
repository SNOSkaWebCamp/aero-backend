import { useEffect, useRef, useState } from 'react';
import { Link, matchPath, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../ui/Button';
import { Popover } from '../ui/Popover';
import { roleLabels } from '../../api/types';
import brand from '../../assets/aero-brand.svg';
import { useAuth } from '../../hooks/useAuth';
import { paths } from '../../routes';

const mainContentId = 'main-content';
export function AppLayout() {
  const { session, sessionStatus, retrySession, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const main = useRef<HTMLElement>(null);
  const previousPath = useRef(location.pathname);
  const [logoutError, setLogoutError] = useState(false);

  useEffect(() => {
    if (previousPath.current === location.pathname) return;
    previousPath.current = location.pathname;
    main.current?.focus({ preventScroll: true });
  }, [location.pathname]);

  const authPage = Boolean(matchPath(paths.login, location.pathname) || matchPath(paths.register, location.pathname));

  async function handleLogout() {
    setLogoutError(false);
    try {
      await logout(() => navigate(paths.catalog, { replace: true, flushSync: true }));
      main.current?.focus({ preventScroll: true });
    } catch {
      setLogoutError(true);
    }
  }

  return (
    <>
      <a className="absolute top-2 left-4 z-10 translate-y-[-150%] rounded-md bg-background px-3 py-2 text-navy focus:translate-y-0" href={`#${mainContentId}`}>К содержимому</a>
      <header className="border-b border-ring bg-navy text-white **:focus-visible:outline-white [&_a]:text-inherit [&_a]:no-underline">
        <nav className="mx-auto flex min-h-[71px] max-w-[1248px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 md:gap-x-7 md:px-6" aria-label="Основная навигация">
          <Link to={paths.catalog} className="inline-flex min-h-11 shrink-0 items-center" aria-label="AERO — каталог">
            <img src={brand} width="76" height="24" alt="" className="h-auto w-[76px]" />
          </Link>
          <div className={`${sessionStatus === 'ready' && session ? 'flex' : 'hidden md:flex'} flex-wrap items-center gap-x-3 text-sm md:gap-x-7 md:text-[15px] [&>a]:min-h-11 [&>a]:items-center [&>a:hover]:text-white/85 [&>a[aria-current=page]]:font-bold`}>
            <NavLink to={paths.catalog} end className="hidden md:inline-flex">Каталог</NavLink>
            {sessionStatus === 'ready' && session?.role === 'renter' && (
              <NavLink to={paths.bookings} className="inline-flex">Мои заявки</NavLink>
            )}
            {sessionStatus === 'ready' && session?.role === 'owner' && (
              <>
                <NavLink to={paths.ownerRequests} className="inline-flex"><span className="md:hidden">Заявки</span><span className="hidden md:inline">Входящие заявки</span></NavLink>
                <NavLink to={paths.ownerEquipment} className="inline-flex"><span className="md:hidden">Объявления</span><span className="hidden md:inline">Мои объявления</span></NavLink>
              </>
            )}
            {sessionStatus === 'ready' && session?.role === 'admin' && (
              <NavLink to={paths.admin} className="inline-flex">Админ-панель</NavLink>
            )}
          </div>
          {sessionStatus === 'ready' && session && (
            <>
              <Button variant="inverse" popoverTarget="account-panel" className="ml-auto min-w-[101px] md:text-[15px]">
                Аккаунт
              </Button>
              <Popover id="account-panel" aria-label="Аккаунт" role="group" className="min-w-32 max-w-[min(16rem,calc(100vw-2rem))]">
                <p className="text-sm font-semibold wrap-anywhere text-navy">{session.name}</p>
                <span className="mt-1.5 inline-block rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-navy">
                  {roleLabels[session.role]}
                </span>
                <div className="mt-3 border-t border-border pt-2">
                  <Button variant="link" className="min-h-9 focus-visible:outline-ring!" onClick={handleLogout}>Выйти</Button>
                </div>
              </Popover>
            </>
          )}
          {sessionStatus === 'ready' && !session && !authPage && (
            <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm md:gap-5 md:text-[15px] [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center [&>a:hover]:text-white/85 [&>a[aria-current=page]]:font-bold">
              <NavLink to={paths.login}>Войти</NavLink>
              <Button asChild className="md:text-[15px]">
                <NavLink to={paths.register}>Регистрация</NavLink>
              </Button>
            </div>
          )}
        </nav>
      </header>
      {logoutError && <p className="mx-auto my-3 max-w-sm wrap-anywhere px-4 text-sm text-destructive" role="alert">Не удалось завершить сессию.</p>}
      <main ref={main} id={mainContentId} className={`flex-1 px-4 pb-12 ${authPage ? 'bg-muted pt-7 md:bg-background md:pt-[76px]' : 'pt-8'}`} tabIndex={-1}>
        {sessionStatus === 'unavailable' && (
          <div className="mx-auto grid max-w-sm justify-items-start gap-4">
            <p role="alert">Не удалось проверить сессию. Проверьте соединение и попробуйте ещё раз.</p>
            <Button onClick={retrySession}>Повторить</Button>
          </div>
        )}
        <Outlet />
      </main>
      <ScrollRestoration />
    </>
  );
}
