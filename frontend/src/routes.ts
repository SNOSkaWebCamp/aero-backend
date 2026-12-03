import { matchPath } from 'react-router-dom';
import type { UserRole } from './api/types';

export const paths = {
  catalog: '/',
  equipment: '/equipment/:id',
  login: '/login',
  register: '/register',
  bookings: '/bookings',
  booking: '/bookings/:id',
  ownerRequests: '/owner/requests',
  ownerEquipment: '/owner/equipment',
  newEquipment: '/owner/equipment/new',
  editEquipment: '/owner/equipment/:id/edit',
  admin: '/admin',
  adminUsers: '/admin/users',
  adminCategories: '/admin/categories',
  adminEquipment: '/admin/equipment',
  adminDisputes: '/admin/disputes',
  adminDispute: '/admin/disputes/:id',
} as const;

const protectedRoutes: Record<string, readonly UserRole[]> = {
  [paths.bookings]: ['renter'],
  [paths.booking]: ['renter', 'owner', 'admin'],
  [paths.ownerRequests]: ['owner'],
  [paths.ownerEquipment]: ['owner'],
  [paths.newEquipment]: ['owner'],
  [paths.editEquipment]: ['owner'],
  [paths.admin]: ['admin'],
  [paths.adminUsers]: ['admin'],
  [paths.adminCategories]: ['admin'],
  [paths.adminEquipment]: ['admin'],
  [paths.adminDisputes]: ['admin'],
  [paths.adminDispute]: ['admin'],
};

export function canAccess(pathname: string, role: UserRole): boolean {
  if (matchPath(paths.catalog, pathname) || matchPath(paths.equipment, pathname)) {
    return true;
  }
  return Object.entries(protectedRoutes).some(
    ([path, roles]) => matchPath(path, pathname) && roles.includes(role),
  );
}

export function authLink(path: typeof paths.login | typeof paths.register, next: string | null) {
  return next ? `${path}?${new URLSearchParams({ next })}` : path;
}

export function afterAuth(role: UserRole, next: string | null, isRegistration: boolean): string {
  if (next?.startsWith('/') && !next.startsWith('//')) {
    try {
      const url = new URL(next, window.location.origin);
      if (url.origin === window.location.origin && canAccess(url.pathname, role)) {
        return url.pathname + url.search + url.hash;
      }
    } catch {
      // Continue to a known route if a manually entered return URL is invalid.
    }
  }

  if (role === 'admin') return paths.admin;
  if (isRegistration) {
    return role === 'owner' ? paths.ownerEquipment : paths.catalog;
  }
  return role === 'owner' ? paths.ownerRequests : paths.bookings;
}
