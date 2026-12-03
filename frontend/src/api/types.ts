export type RegistrationRole = 'renter' | 'owner';
export type UserRole = RegistrationRole | 'admin';

export const roleLabels = {
  renter: 'Арендатор',
  owner: 'Владелец',
  admin: 'Администратор',
} satisfies Record<UserRole, string>;

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && Object.hasOwn(roleLabels, value);
}

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: { role_name: UserRole };
}

export interface AdminStats {
  users: number;
  categories: number;
  equipment: number;
  bookings: number;
}

export interface Session {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  name: string;
  role: RegistrationRole;
}

export interface AuthChallenge {
  challenge_id: string;
  email: string;
  expires_at: string;
  resend_at: string;
}

export type AuthField = 'name' | 'email' | 'password' | 'role';

type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_taken'
  | 'validation'
  | 'invalid_code'
  | 'expired_code'
  | 'attempts_exhausted'
  | 'rate_limited'
  | 'unavailable';

export class AuthError extends Error {
  constructor(readonly code: AuthErrorCode, readonly fields: readonly AuthField[] = []) {
    super(code);
    this.name = 'AuthError';
  }
}

export interface AuthClient {
  getSession(): Promise<Session | null>;
  login(input: Credentials): Promise<AuthChallenge>;
  register(input: Registration): Promise<AuthChallenge>;
  verify(challengeId: string, code: string): Promise<void>;
  resend(challengeId: string): Promise<AuthChallenge>;
  logout(): Promise<void>;
}

export function isCategoryId(value: unknown): value is number | string {
  return Number.isSafeInteger(value) || (typeof value === 'string' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value));
}

export interface Category {
  id: number | string;
  name: string;
  slug: string;
}

export interface EquipmentImage {
  id: string;
  url: string;
  position: number;
}

export interface Equipment {
  id: string;
  owner_id: string;
  owner_name?: string | null;
  category_id: Category['id'];
  title: string;
  description: string | null;
  price_per_day: string;
  deposit: string;
  is_active: boolean;
  created_at: string;
  images?: EquipmentImage[];
}

export type EquipmentInput = Pick<Equipment, 'category_id' | 'title' | 'description' | 'price_per_day' | 'deposit'>;

export interface EquipmentPage {
  items: Equipment[];
  total: number;
  page: number;
  size: number;
}

export interface BusyDateRange {
  start_date: string;
  end_date: string;
}

export interface BookingCreate extends BusyDateRange {
  equipment_id: string;
}

export interface BookingReceipt extends BookingCreate {
  id: string;
  renter_id: string;
  days: number;
  total_price: string;
  deposit_amount: string;
}

export type BookingResult =
  | { status: 'created'; booking: BookingReceipt }
  | { status: 'busy' | 'period' | 'own' | 'forbidden' | 'unauthorized' };

export const bookingStatusLabels = {
  sent: 'Отправлена',
  confirmed: 'Подтверждена',
  active: 'В аренде',
  completed: 'Завершена',
  cancelled: 'Отменена',
  dispute: 'Спор',
} as const;

export type BookingStatus = keyof typeof bookingStatusLabels;

export function isBookingStatus(value: unknown): value is BookingStatus {
  return typeof value === 'string' && Object.hasOwn(bookingStatusLabels, value);
}

export interface BookingSummary extends BookingReceipt {
  equipment_title?: string | null;
  renter_name?: string | null;
  status: BookingStatus;
  cancel_reason?: string | null;
}

export interface BookingHistoryEntry {
  id: string;
  from_status?: string | null;
  changed_by?: string | null;
  to_status: string;
  comment: string | null;
  created_at: string;
}

export interface BookingDetail extends BookingSummary {
  price_per_day: string;
  deposit_status?: string;
  cancel_reason: string | null;
  status_history: BookingHistoryEntry[];
}

export type AuthorizedReadResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'unauthorized' | 'forbidden' | 'not_found' };
