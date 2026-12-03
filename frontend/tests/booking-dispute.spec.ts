import { bookingTimes, ownerId, renterId } from './bookingFixtures';
import { expect, test } from '@playwright/test';
import { expectSessionRequest, setTestSession } from './authSupport';
import type { BookingDetail } from '../src/api/types';

const detail = '/bookings/0b9a5262-9345-5803-9294-90ebd55c4a6f';
const writtenAt = '2027-03-27T09:00:00Z';
const comment = 'Перфоратор отключается во время работы.';

for (const openedBy of ['renter', 'owner'] as const) {
  for (const width of [390, 1440]) {
    test('спор из активной аренды · ' + openedBy + ' · ' + width + ' px', async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let role: 'renter' | 'owner' = openedBy;
      let booking: BookingDetail = {
        ...bookingTimes,
        id: '0b9a5262-9345-5803-9294-90ebd55c4a6f', renter_id: renterId, equipment_id: 'c762147b-cab9-4936-919c-858202f3f14e', equipment_title: 'Перфоратор Bosch',
        start_date: '2027-03-27', end_date: '2027-03-28', days: 2,
        price_per_day: '2500.00', total_price: '5000.00', deposit_amount: '10000.00', deposit_status: 'pending',
        status: 'confirmed', cancel_reason: null, status_history: [],
      };
      let writes = 0;
      await setTestSession(page, 'test-token');
      await page.route('**/api/auth/me', (route) => route.fulfill({
        json: { id: role === 'owner' ? ownerId : renterId, name: 'Тест', email: 'test@example.com', role: { role_name: role } },
      }));
      await page.route('**/api' + detail, (route) => route.fulfill({ json: booking }));
      await page.route(/\/api\/bookings(?:\?.*)?$/, (route) => {
        const status = new URL(route.request().url()).searchParams.get('status');
        return route.fulfill({ json: !status || status === booking.status ? [booking] : [] });
      });
      await page.route('**/api/owner/requests', (route) => route.fulfill({ json: [booking] }));
      let release!: () => void;
      const pending = new Promise<void>((resolve) => { release = resolve; });
      await page.route('**/api' + detail + '/status', async (route) => {
        writes++;
        expect(booking.status).toBe('active');
        expect(route.request().method()).toBe('PATCH');
        await expectSessionRequest(route, 'test-token');
        expect(route.request().postDataJSON()).toEqual({ to_status: 'dispute', comment });
        if (writes === 1) {
          await pending;
          return route.fulfill({ status: 503 });
        }
        booking = {
          ...booking, status: 'dispute',
          status_history: [{
            id: crypto.randomUUID(), from_status: 'active', to_status: 'dispute', changed_by: role === 'owner' ? ownerId : renterId,
            comment: 'Принято сервером: ' + comment, created_at: writtenAt,
          }],
        };
        return route.fulfill({ json: booking });
      });

      const trigger = page.getByRole('button', { name: 'Открыть спор', exact: true });
      const modal = page.getByRole('dialog', { name: 'Открыть спор' });
      const textarea = modal.getByRole('textbox', { name: 'Комментарий' });
      const submit = modal.getByRole('button', { name: 'Открыть спор', exact: true });
      await page.goto(detail);
      await expect(page.getByText('Подтверждена', { exact: true })).toBeVisible();
      await expect(trigger).toHaveCount(0);
      booking = { ...booking, deposit_status: 'held', status: 'active' };
      await page.reload();
      await trigger.press('Enter');
      await expect(modal).toBeVisible();
      await expect(textarea).toBeFocused();
      const bounds = await modal.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();
      await expect(trigger).toBeFocused();
      await trigger.press('Space');
      await page.keyboard.press('Tab');
      await expect(modal.getByRole('button', { name: 'Отмена' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(trigger).toBeFocused();
      await trigger.press('Enter');

      await submit.press('Enter');
      await expect(textarea).toBeFocused();
      await expect(modal.getByRole('alert')).toHaveText('Введите комментарий, чтобы открыть спор.');
      await textarea.fill('  ');
      await submit.press('Enter');
      await expect(textarea).toHaveAttribute('aria-invalid', 'true');
      expect(writes).toBe(0);
      await textarea.fill('  ' + comment + '  ');
      await submit.press('Enter');
      await expect(modal.getByRole('button', { name: 'Открываем спор…' })).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(modal).toBeVisible();
      release();
      await expect(modal.getByRole('alert')).toHaveText('Не удалось открыть спор. Повторите отправку.');
      await expect(textarea).toHaveValue('  ' + comment + '  ');
      await submit.press('Enter');

      await expect(modal).toBeHidden();
      await expect(page.getByText('Спор', { exact: true })).toHaveCount(2);
      await expect(page.getByText('Принято сервером: ' + comment)).toBeVisible();
      await expect(page.locator('time')).toHaveAttribute('datetime', writtenAt);
      await expect(page.getByText('Залог получен')).toBeVisible();
      await expect(trigger).toHaveCount(0);
      expect(writes).toBe(2);

      for (const listRole of [openedBy, openedBy === 'owner' ? 'renter' : 'owner'] as const) {
        role = listRole;
        const owner = role === 'owner';
        await page.goto(owner ? '/owner/requests' : '/bookings');
        const name = owner ? 'Входящие заявки' : 'Мои заявки';
        const list = width === 390 ? page.getByRole('list', { name }) : page.getByRole('table', { name });
        await expect(list.getByText('Спор', { exact: true })).toBeVisible();
        if (!owner) {
          await page.getByRole('button', { name: width === 390 ? 'Статусы' : 'Фильтр по статусу' }).click();
          await page.getByRole('button', { name: 'В споре', exact: true }).click();
          await expect(page).toHaveURL(/\?status=dispute$/);
          await expect(list.getByText('Спор', { exact: true })).toBeVisible();
        }
      }
    });
  }
}
