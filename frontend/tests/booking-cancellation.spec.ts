import { bookingTimes, renterId } from './bookingFixtures';
import { expect, test, type Page } from '@playwright/test';
import { expectSessionRequest, setTestSession } from './authSupport';
import { mockCategories, mockEquipment } from '../dev/mockCatalog';
import type { BookingDetail } from '../src/api/types';

const item = mockEquipment[0];
const card = '/equipment/' + item.id;
const detail = '/bookings/dbe9721d-e021-5223-89fc-fbbf88297900';
const range = { start_date: '2027-03-27', end_date: '2027-03-28' };
const sent: BookingDetail = {
  ...bookingTimes,
  deposit_status: 'none', ...range, id: 'dbe9721d-e021-5223-89fc-fbbf88297900', equipment_id: item.id, equipment_title: item.title,
  renter_id: renterId, status: 'sent', days: 2, price_per_day: '2500.00',
  total_price: '5000.00', deposit_amount: '10000.00', cancel_reason: null,
  status_history: [{ id: crypto.randomUUID(), changed_by: renterId, from_status: null, to_status: 'sent', comment: null, created_at: '2027-03-25T08:00:00Z' }],
};
const history = (page: Page) => page.getByRole('heading', { name: 'История заявки' }).locator('..');
const cancel = (page: Page) => page.getByRole('button', { name: 'Отменить заявку', exact: true });

async function authorize(page: Page, role: 'owner' | 'renter') {
  await setTestSession(page, 'test-token');
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: { id: role === 'owner' ? item.owner_id : sent.renter_id, email: 'test@example.com', name: 'Тест', role: { role_name: role } },
  }));
}

for (const [role, status, width] of [
  ['renter', 'sent', 390], ['renter', 'confirmed', 1440], ['owner', 'confirmed', 390], ['owner', 'confirmed', 1440],
] as const) {
  test(['отмена освобождает период', role, status, width].join(' '), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2027-03-27T11:00:00Z'));
    await authorize(page, role);
    let booking: BookingDetail = { ...sent, status, deposit_status: status === 'confirmed' ? 'pending' : 'none' };
    if (status === 'confirmed') {
      booking.status_history = [...sent.status_history, {
        id: crypto.randomUUID(), changed_by: item.owner_id, from_status: 'sent', to_status: 'confirmed',
        comment: null, created_at: '2027-03-26T09:00:00Z',
      }];
    }
    let writes = 0;
    const busy = () => booking.status !== 'cancelled';
    await page.route('**/api/categories', (route) => route.fulfill({ json: mockCategories }));
    await page.route('**/api/equipment?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      expect(params.get('start_date')).toBe(range.start_date);
      expect(params.get('end_date')).toBe(range.end_date);
      const items = busy() ? [] : [item];
      return route.fulfill({ json: { items, total: items.length, page: 1, size: 6 } });
    });
    await page.route('**/api' + card, (route) => route.fulfill({ json: item }));
    await page.route('**/api' + card + '/busy-ranges', (route) => route.fulfill({ json: busy() ? [range] : [] }));
    await page.route('**/api' + detail, (route) => route.fulfill({ json: booking }));
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const reason = role === 'owner' ? 'cancelled_by_owner' : 'cancelled_by_renter';
    await page.route('**/api' + detail + '/status', async (route) => {
      writes++;
      expect(route.request().method()).toBe('PATCH');
      await expectSessionRequest(route, 'test-token');
      expect(route.request().postDataJSON()).toEqual({ to_status: 'cancelled', cancel_reason: reason });
      await pending;
      booking = {
        ...booking, status: 'cancelled', cancel_reason: reason,
        status_history: [...booking.status_history, {
          id: crypto.randomUUID(), changed_by: role === 'owner' ? item.owner_id : renterId, from_status: booking.status, to_status: 'cancelled', comment: 'Отмена сохранена сервером',
          created_at: '2027-03-27T09:00:00Z',
        }],
      };
      await route.fulfill({ json: booking });
    });

    const catalog = '/?start_date=' + range.start_date + '&end_date=' + range.end_date;
    const equipment = page.getByRole('link', { name: /Подробнее/ });
    const day = page.getByRole('button', { name: /^27 марта/ });
    await page.goto(catalog);
    await expect(page.getByText(/Оборудование не найдено/)).toBeVisible();
    await page.goto(card);
    await expect(day).toBeDisabled();
    await page.goto(detail);
    await cancel(page).press('Enter');
    await expect(cancel(page)).toBeDisabled();
    if (role === 'owner') await expect(page.getByRole('button', { name: /^Отметить выдачу/ })).toBeDisabled();
    await cancel(page).press('Enter');
    release();
    await expect(history(page).getByRole('listitem').first()).toContainText(
      role === 'owner' ? 'Заявка отменена владельцем' : 'Заявка отменена арендатором',
    );
    await expect(history(page).getByText('Отмена сохранена сервером')).toBeVisible();
    await expect(page.getByText('Даты этой заявки освобождены.', { exact: true })).toBeVisible();
    await expect(page.getByText('Ожидается залог')).toHaveCount(0);
    await expect(cancel(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(writes).toBe(1);

    await page.goto(catalog);
    await equipment.click();
    await expect(day).toBeEnabled();
  });
}

for (const [width, role, comment] of [
  [390, 'renter', 'Владелец не ответил за 24 часа.'],
  [1440, 'renter', 'Выдачу не отметили в день начала аренды.'],
  [1440, 'owner', null],
] as const) {
  test(['автоотмена', width, comment ?? 'без уточнения'].join(' '), async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authorize(page, role);
    await page.route('**/api' + detail, (route) => route.fulfill({ json: {
      ...sent, status: 'cancelled', cancel_reason: 'expired',
      status_history: [...sent.status_history, {
        id: crypto.randomUUID(), changed_by: null, from_status: 'sent', to_status: 'cancelled', comment, created_at: '2027-03-28T00:00:00Z',
      }],
    } }));
    await page.goto(detail);
    await expect(page.getByText('Отменена автоматически', { exact: true })).toBeVisible();
    await expect(page.locator('dd').filter({ hasText: comment ?? 'Срок заявки истёк' })).toBeVisible();
    await expect(history(page).getByRole('listitem').first()).toContainText('Заявка отменена автоматически');
    await expect(history(page).locator('time').first()).toHaveAttribute('datetime', '2027-03-28T00:00:00Z');
    await expect(cancel(page)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const role of ['owner', 'renter'] as const) {
  test('выдача параллельно с отменой для ' + role, async ({ page }) => {
    await authorize(page, role);
    let status = role === 'owner' ? 'sent' : 'confirmed';
    await page.route('**/api' + detail, (route) => route.fulfill({ json: { ...sent, status } }));
    await page.route('**/api' + detail + '/status', (route) => {
      status = 'active';
      return route.fulfill({ status: 409 });
    });
    await page.goto(detail);
    if (role === 'owner') {
      await expect(page.getByRole('button', { name: 'Отклонить заявку' })).toBeVisible();
      await expect(cancel(page)).toHaveCount(0);
      status = 'confirmed';
      await page.reload();
    }
    await cancel(page).click();
    await expect(page.getByRole('alert')).toHaveText('Статус заявки уже изменился на сервере.');
    await expect(page.getByText('В аренде', { exact: true })).toBeVisible();
    await expect(cancel(page)).toHaveCount(0);
  });
}
