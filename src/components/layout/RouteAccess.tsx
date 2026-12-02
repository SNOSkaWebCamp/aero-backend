import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { afterAuth, authLink, canAccess, paths } from '../../routes';
import { RouteMessage } from './RouteMessage';

export function GuestRoute({ registration = false }: { registration?: boolean }) {
  const { sessionStatus, session } = useAuth();
  const [search] = useSearchParams();
  if (sessionStatus === 'unavailable') return null;
  if (sessionStatus === 'checking') return <p className="mx-auto my-3 max-w-sm px-4 text-sm" role="status">Проверяем сессию…</p>;
  if (session) {
    return <Navigate to={afterAuth(session.role, search.get('next'), registration)} replace />;
  }
  return <Outlet />;
}

export function RequireAccess() {
  const { sessionStatus, session } = useAuth();
  const { pathname, search, hash } = useLocation();
  if (sessionStatus === 'unavailable') return null;
  if (sessionStatus === 'checking') return <p className="mx-auto my-3 max-w-sm px-4 text-sm" role="status">Проверяем сессию…</p>;
  if (!session) {
    return <Navigate to={authLink(paths.login, pathname + search + hash)} replace />;
  }
  if (!canAccess(pathname, session.role)) {
    return (
      <RouteMessage title="Доступ ограничен" description="Этот раздел недоступен для вашей роли." />
    );
  }
  return <Outlet />;
}
