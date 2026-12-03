import { dateTime, rentalDays } from '../dates';
import { isBookingStatus, isCategoryId, type BookingDetail, type BookingHistoryEntry, type BookingReadResult, type BookingSummary } from './types';
import { AuthError, type AuthClient, type AuthField, type BookingCreate, type BookingReceipt, type BookingResult, type BusyDateRange, type Category, type Credentials, type Equipment, type EquipmentImage, type EquipmentPage, type EquipmentInput, type Session } from './types';

const apiBase = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const tokenKey = 'aero.accessToken';

async function request(path: string, init?: RequestInit, timeoutMs = 10000): Promise<Response> {
  try {
    const timeout = AbortSignal.timeout(timeoutMs);
    return await fetch(apiBase + path, {
      ...init,
      signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch {
    throw new AuthError('unavailable');
  }
}

function post(path: string, body: Credentials): Promise<Response> {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new AuthError('unavailable');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAuthField(value: unknown): value is AuthField {
  return value === 'name' || value === 'email' || value === 'password' || value === 'role';
}

async function validationError(response: Response): Promise<AuthError> {
  const body = await readJson(response);
  const fields: AuthField[] = [];
  if (isRecord(body) && Array.isArray(body.detail)) {
    for (const item of body.detail) {
      if (isRecord(item) && Array.isArray(item.loc) && item.loc[0] === 'body' && isAuthField(item.loc[1])) {
        fields.push(item.loc[1]);
      }
    }
  }
  return new AuthError('validation', fields);
}

async function getProfile(token: string): Promise<Session | null> {
  const response = await request('/auth/me', { headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) return null;
  if (!response.ok) throw new AuthError('unavailable');

  const user = await readJson(response);
  if (
    !isRecord(user) || typeof user.id !== 'string' || typeof user.email !== 'string' ||
    typeof user.name !== 'string' || !isRecord(user.role)
  ) {
    throw new AuthError('unavailable');
  }
  const role = user.role.role_name;
  if (role !== 'renter' && role !== 'owner' && role !== 'admin') throw new AuthError('unavailable');
  return { id: user.id, email: user.email, name: user.name, role };
}

async function login(input: Credentials): Promise<Session> {
  const response = await post('/auth/login', input);
  if (response.status === 401) throw new AuthError('invalid_credentials');
  if (response.status === 422) throw await validationError(response);
  if (!response.ok) throw new AuthError('unavailable');

  const body = await readJson(response);
  if (!isRecord(body) || typeof body.access_token !== 'string' || !body.access_token) {
    throw new AuthError('unavailable');
  }
  const session = await getProfile(body.access_token);
  if (!session) throw new AuthError('unavailable');
  sessionStorage.setItem(tokenKey, body.access_token);
  return session;
}

export const authClient: AuthClient = {
  async getSession() {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) return null;
    const session = await getProfile(token);
    if (!session) sessionStorage.removeItem(tokenKey);
    return session;
  },
  login,
  async register(input) {
    const response = await post('/auth/register', input);
    if (response.status === 409) throw new AuthError('email_taken');
    if (response.status === 422) throw await validationError(response);
    if (!response.ok) throw new AuthError('unavailable');

    try {
      const profile = await readJson(response);
      const email = isRecord(profile) && typeof profile.email === 'string' ? profile.email : input.email;
      return await login({ email, password: input.password });
    } catch {
      throw new AuthError('registered_sign_in_failed');
    }
  },
  async logout() {
    sessionStorage.removeItem(tokenKey);
  },
};

function isMoney(value: unknown): value is string {
  return typeof value === 'string' && /^\d+(\.\d{1,2})?$/.test(value) && Number.isFinite(Number(value));
}

function isEquipmentImage(value: unknown): value is EquipmentImage {
  return isRecord(value) && typeof value.id === 'string' &&
    typeof value.url === 'string' && /^\/uploads\/equipment\/[a-z\d_-]+\.(jpg|png|webp)$/i.test(value.url) &&
    typeof value.position === 'number' && Number.isSafeInteger(value.position) && value.position >= 0;
}

function isEquipment(value: unknown): value is Equipment {
  return isRecord(value) && typeof value.id === 'string' && typeof value.owner_id === 'string' &&
    (value.owner_name == null || typeof value.owner_name === 'string') &&
    isCategoryId(value.category_id) && typeof value.title === 'string' &&
    (value.description === null || typeof value.description === 'string') &&
    isMoney(value.price_per_day) && isMoney(value.deposit) &&
    typeof value.is_active === 'boolean' && typeof value.created_at === 'string' &&
    (value.images === undefined || (Array.isArray(value.images) && value.images.every(isEquipmentImage)));
}

function isCategory(value: unknown): value is Category {
  return isRecord(value) && isCategoryId(value.id) &&
    typeof value.name === 'string' && typeof value.slug === 'string';
}

function isBusyRange(value: unknown): value is BusyDateRange {
  return isRecord(value) && typeof value.start_date === 'string' && typeof value.end_date === 'string' &&
    dateTime(value.start_date) <= dateTime(value.end_date);
}

function isBookingReceipt(value: unknown): value is BookingReceipt {
  return isRecord(value) && typeof value.id === 'string' && Boolean(value.id) &&
    typeof value.equipment_id === 'string' && typeof value.renter_id === 'string' &&
    typeof value.start_date === 'string' && typeof value.end_date === 'string' &&
    typeof value.days === 'number' && value.days > 0 && value.days === rentalDays(value.start_date, value.end_date) &&
    isMoney(value.total_price) && isMoney(value.deposit_amount);
}

function isBookingSummary(value: unknown): value is BookingSummary {
  return isRecord(value) && isBookingStatus(value.status) &&
    (value.equipment_title == null || typeof value.equipment_title === 'string') &&
    (value.renter_name == null || typeof value.renter_name === 'string') &&
    (value.cancel_reason == null || typeof value.cancel_reason === 'string') && isBookingReceipt(value);
}

function isHistoryEntry(value: unknown): value is BookingHistoryEntry {
  return isRecord(value) && typeof value.id === 'string' && typeof value.to_status === 'string' &&
    (value.from_status == null || typeof value.from_status === 'string') &&
    (value.changed_by == null || typeof value.changed_by === 'string') &&
    (value.comment === null || typeof value.comment === 'string') &&
    typeof value.created_at === 'string' && Number.isFinite(Date.parse(value.created_at));
}

function isBookingDetail(value: unknown): value is BookingDetail {
  return isRecord(value) && isMoney(value.price_per_day) &&
    (value.cancel_reason === null || typeof value.cancel_reason === 'string') &&
    (value.deposit_status === undefined || typeof value.deposit_status === 'string') &&
    Array.isArray(value.status_history) && value.status_history.every(isHistoryEntry) && isBookingSummary(value);
}

async function readAuthorized<T>(
  path: string, signal: AbortSignal, validate: (body: unknown) => body is T,
): Promise<BookingReadResult<T>> {
  const token = sessionStorage.getItem(tokenKey);
  if (!token) return { status: 'unauthorized' };
  const response = await request(path, { signal, headers: { Authorization: `Bearer ${token}` } });
  if (response.status === 401) return { status: 'unauthorized' };
  if (response.status === 403) return { status: 'forbidden' };
  if (response.status === 404) return { status: 'not_found' };
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await readJson(response);
  if (!validate(body)) throw new Error('Invalid API response');
  return { status: 'ok', data: body };
}

type BookingDecision =
  | { to_status: 'confirmed' | 'active' | 'completed' }
  | { to_status: 'dispute'; comment: string }
  | { to_status: 'cancelled'; cancel_reason: 'rejected_by_owner' | 'cancelled_by_renter' | 'cancelled_by_owner' };

export const bookingClient = {
  list(status: string, signal: AbortSignal) {
    const filter = isBookingStatus(status) ? status : null;
    const query = filter ? `?${new URLSearchParams({ status: filter })}` : '';
    return readAuthorized(`/bookings${query}`, signal, (body): body is BookingSummary[] =>
      Array.isArray(body) && body.every((item) => isBookingSummary(item) && (!filter || item.status === filter)),
    );
  },
  detail(id: string, signal: AbortSignal) {
    return readAuthorized(`/bookings/${encodeURIComponent(id)}`, signal, (body): body is BookingDetail =>
      isBookingDetail(body) && body.id === id,
    );
  },
  incomingRequests(_key: string, signal: AbortSignal) {
    return readAuthorized('/owner/requests', signal, (body): body is BookingSummary[] =>
      Array.isArray(body) && body.every(isBookingSummary),
    );
  },
  async decide(id: string, decision: BookingDecision) {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) return 'unauthorized';

    const response = await request(`/bookings/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(decision),
    });
    if (response.status === 401) return 'unauthorized';
    if (response.status === 403) return 'forbidden';
    if (response.status === 404) return 'not_found';
    if (response.status === 409) return 'conflict';
    if (!response.ok) throw new Error(`Booking HTTP ${response.status}`);
    return 'ok';
  },
  async create(input: BookingCreate, renterId: string): Promise<BookingResult> {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) return { status: 'unauthorized' };

    const response = await request('/bookings', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (response.status === 401) return { status: 'unauthorized' };
    if (response.status === 409) return { status: 'busy' };
    if (response.status === 422) return { status: 'period' };
    if (response.status === 403) {
      const body: unknown = await response.json().catch(() => null);
      return { status: isRecord(body) && body.detail === 'own_equipment' ? 'own' : 'forbidden' };
    }
    if (!response.ok) throw new Error(`Booking HTTP ${response.status}`);

    const body = await readJson(response);
    if (!isRecord(body) || body.status !== 'sent' || !isBookingReceipt(body) ||
      body.equipment_id !== input.equipment_id || body.renter_id !== renterId ||
      body.start_date !== input.start_date || body.end_date !== input.end_date) {
      throw new Error('Invalid booking receipt');
    }
    return { status: 'created', booking: body };
  },
};

async function getCatalogJson(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await request(path, { signal });
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
  return readJson(response);
}

export const catalogClient = {
  async detail(id: string, signal: AbortSignal): Promise<Equipment | null> {
    const response = await request(`/equipment/${encodeURIComponent(id)}`, { signal });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
    const body = await readJson(response);
    if (!isEquipment(body) || body.id !== id) throw new Error('Invalid equipment detail');
    return body.is_active ? body : null;
  },
  async busyRanges(id: string, signal: AbortSignal): Promise<BusyDateRange[]> {
    const body = await getCatalogJson(`/equipment/${encodeURIComponent(id)}/busy-ranges`, signal);
    if (!Array.isArray(body) || !body.every(isBusyRange)) throw new Error('Invalid busy ranges');
    return body;
  },
  async list(query: string, signal: AbortSignal): Promise<EquipmentPage> {
    const body = await getCatalogJson(`/equipment?${query}`, signal);
    if (
      !isRecord(body) || !Array.isArray(body.items) || !body.items.every((item) => isEquipment(item) && item.is_active) ||
      typeof body.total !== 'number' || !Number.isSafeInteger(body.total) || body.total < 0 ||
      typeof body.page !== 'number' || !Number.isSafeInteger(body.page) || body.page < 1 ||
      typeof body.size !== 'number' || !Number.isSafeInteger(body.size) || body.size < 1
    ) {
      throw new Error('Invalid equipment page');
    }
    return { items: body.items, total: body.total, page: body.page, size: body.size };
  },
  async categories(signal: AbortSignal): Promise<Category[]> {
    const body = await getCatalogJson('/categories', signal);
    if (!Array.isArray(body) || !body.every(isCategory)) throw new Error('Invalid categories');
    return body;
  },
};

const ownerEquipmentPath = '/owner/equipment';
const equipmentPath = (id: string) => ownerEquipmentPath + '/' + encodeURIComponent(id);

export class EquipmentWriteError extends Error {
  constructor(readonly status: number) {
    super('Equipment HTTP ' + status);
  }
}

export const ownerEquipmentClient = {
  list(ownerId: string, signal: AbortSignal) {
    return readAuthorized(ownerEquipmentPath, signal, (body): body is Equipment[] =>
      Array.isArray(body) && body.every((item) => isEquipment(item) && item.owner_id === ownerId),
    );
  },
  detail(id: string, signal: AbortSignal) {
    return readAuthorized(equipmentPath(id), signal, (body): body is Equipment =>
      isEquipment(body) && body.id === id,
    );
  },
  async save(id: string | null, input: EquipmentInput | { is_active: boolean }) {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) throw new EquipmentWriteError(401);
    const response = await request(id === null ? ownerEquipmentPath : equipmentPath(id), {
      method: id === null ? 'POST' : 'PATCH',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new EquipmentWriteError(response.status);
    if (id !== null) return id;
    const listing = await readJson(response);
    if (!isEquipment(listing) || !listing.id) throw new EquipmentWriteError(0);
    return listing.id;
  },
  async uploadImage(id: string, file: File): Promise<EquipmentImage> {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) throw new EquipmentWriteError(401);
    const body = new FormData();
    body.append('file', file);
    const response = await request(`/equipment/${encodeURIComponent(id)}/images`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body,
    }, 60000);
    if (!response.ok) throw new EquipmentWriteError(response.status);
    const image = await readJson(response);
    if (!isEquipmentImage(image)) throw new EquipmentWriteError(0);
    return image;
  },
  async deleteImage(id: string, imageId: string): Promise<void> {
    const token = sessionStorage.getItem(tokenKey);
    if (!token) throw new EquipmentWriteError(401);
    const response = await request(`/equipment/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer ' + token },
    });
    if (!response.ok && response.status !== 404) throw new EquipmentWriteError(response.status);
  },
};
