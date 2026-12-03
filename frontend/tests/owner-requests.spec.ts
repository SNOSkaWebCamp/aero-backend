import { bookingTimes, ownerId, renterId } from './bookingFixtures';
import { expect, test, type Page } from '@playwright/test';
import { expectSessionRequest, setTestSession } from './authSupport';
import type { BookingDetail } from '../src/api/types';

const sent: BookingDetail = {
  ...bookingTimes,
  deposit_status: 'none', id: '34beb3f0-6ff2-5972-87c1-f7424dcc08f6', equipment_id: '9e82ceb0-4e34-5f8c-ba48-bb9cdc1536ed', equipment_title: 'Перфоратор Bosch', renter_id: renterId,
  status: 'sent', start_date: '2027-03-27', end_date: '2027-03-28', days: 2,
  price_per_day: '2500.00', total_price: '5000.00', deposit_amount: '10000.00', cancel_reason: null,
  status_history: [{ id: crypto.randomUUID(), changed_by: renterId, from_status: null, to_status: 'sent', comment: null, created_at: '2027-03-26T08:00:00Z' }],
};
const listPath = '/owner/requests';
const detailPath = `/bookings/${sent.id}`;

async function authorize(page: Page, role = 'owner') {
  await setTestSession(page, 'request-token');
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: { id: role === 'owner' ? ownerId : renterId, email: 'test@example.com', name: 'Тест', role: { role_name: role } },
  }));
}

function updated(status: 'confirmed' | 'cancelled', reason: string | null = null): BookingDetail {
  return {
    ...sent,
    status,
    deposit_status: status === 'confirmed' ? 'pending' : 'none',
    cancel_reason: reason,
    status_history: [...sent.status_history, {
      id: crypto.randomUUID(), changed_by: ownerId, from_status: 'sent', to_status: status, comment: 'Событие с сервера', created_at: '2027-03-26T10:00:00Z',
    }],
  };
}

for (const width of [390, 1440]) {
  const mobile = width === 390;
  for (const confirm of [true, false]) {
    test(`${confirm ? 'подтверждение' : 'отклонение'} и история на ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await authorize(page);
      let booking = sent;
      let patches = 0;
      let release!: () => void;
      const pending = new Promise<void>((resolve) => { release = resolve; });
      await page.route(`**/api${listPath}`, async (route) => {
        await expectSessionRequest(route, 'request-token');
        return route.fulfill({ json: [booking] });
      });
      await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: booking }));
      await page.route(`**/api${detailPath}/status`, async (route) => {
        patches++;
        expect(route.request().method()).toBe('PATCH');
        await expectSessionRequest(route, 'request-token');
        expect(route.request().postDataJSON()).toEqual(confirm
          ? { to_status: 'confirmed' }
          : { to_status: 'cancelled', cancel_reason: 'rejected_by_owner' });
        await pending;
        booking = confirm ? updated('confirmed') : updated('cancelled', 'rejected_by_owner');
        await route.fulfill({ json: booking });
      });

      await page.goto(listPath);
      const view = page.getByRole(mobile ? 'list' : 'table', { name: 'Входящие заявки' });
      const currentStatus = view.getByText('Ожидает решения');
      await expect(currentStatus).toBeVisible();
      await expect(view.getByText(sent.renter_id)).toBeVisible();
      await expect(view.getByText('5 000 ₽')).toBeVisible();
      await expect(view.getByText('10 000 ₽')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      const details = view.getByRole('link', { name: /Подробнее/ });

      const accept = page.getByRole('button', { name: /^Подтвердить/ });
      const reject = page.getByRole('button', { name: /^Отклонить/ });
      if (mobile) {
        await details.click();
      } else {
        const left = (await currentStatus.boundingBox())!.x;
        expect((await details.boundingBox())!.x).toBe(left);
        expect((await reject.boundingBox())!.x).toBe(left);
      }
      await (confirm ? accept : reject).press('Enter');
      await expect(accept).toBeDisabled();
      await expect(reject).toBeDisabled();
      await expect(page.getByText('Сохраняем решение…')).toBeVisible();
      release();

      await expect(page.getByText('Решение сохранено.')).toBeVisible();
      const label = confirm ? 'Подтверждена' : 'Отменена';
      await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
      await expect(accept).toHaveCount(0);
      await expect(reject).toHaveCount(0);
      if (!mobile) await details.click();
      await expect(page).toHaveURL(detailPath);
      const history = page.getByRole('heading', { name: 'История заявки' }).locator('..');
      await expect(history.getByRole('listitem').first()).toContainText(confirm ? 'Подтверждена' : 'Заявка отклонена владельцем');
      await expect(history.getByText('Событие с сервера')).toBeVisible();
      await expect(history.locator('time').first()).toHaveAttribute('datetime', '2027-03-26T10:00:00Z');
      if (!confirm) await expect(page.getByText('Владелец отклонил заявку', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.getByRole('link', { name: 'К входящим заявкам' }).click();
      await expect(view.getByText(label, { exact: true })).toBeVisible();
      expect(patches).toBe(1);
    });
  }
}

for (const surface of [listPath, detailPath]) {
  test(`конфликт статуса на ${surface}`, async ({ page }) => {
    await authorize(page);
    let booking = sent;
    let patches = 0;
    await page.route(`**/api${listPath}`, (route) => route.fulfill({ json: [booking] }));
    await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: booking }));
    await page.route(`**/api${detailPath}/status`, (route) => {
      patches++;
      booking = updated('cancelled', 'expired');
      return route.fulfill({ status: 409 });
    });
    await page.goto(surface);
    await page.getByRole('button', { name: /^Подтвердить/ }).click();
    await expect(page.getByRole('alert')).toHaveText('Статус заявки уже изменился на сервере.');
    await expect(page.getByRole('button', { name: /^Подтвердить|^Отклонить/ })).toHaveCount(0);
    if (surface === listPath) await page.getByRole('link', { name: /Подробнее/ }).click();
    await expect(page.getByText('Отменена автоматически', { exact: true })).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'Заявка отменена автоматически' })).toContainText('Событие с сервера');
    expect(patches).toBe(1);
  });
}

test('загрузка, ошибка и повтор входящих заявок', async ({ page }) => {
  await authorize(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api${listPath}`, (route) => route.fulfill({ json: [] }));
  await page.route(`**/api${listPath}`, async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  }, { times: 1 });
  await page.goto(listPath);
  await expect(page.getByText('Загружаем данные…')).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('status')).toHaveText('Входящих заявок пока нет.');
});

test('арендатор читает свои детали без действий владельца и не может открыть входящие', async ({ page }) => {
  await authorize(page, 'renter');
  await page.goto(listPath);
  await expect(page.getByRole('heading', { name: 'Доступ ограничен' })).toBeVisible();
  await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: sent }));
  await page.goto(detailPath);
  await expect(page.getByRole('heading', { name: 'История заявки' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Подтвердить|^Отклонить/ })).toHaveCount(0);
});

test('после потери ответа статус перечитывается без повторной мутации', async ({ page }) => {
  await authorize(page);
  let booking = sent;
  let patches = 0;
  await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: booking }));
  await page.route(`**/api${detailPath}/status`, (route) => {
    patches++;
    booking = updated('confirmed');
    return route.abort('failed');
  });
  await page.goto(detailPath);
  await page.getByRole('button', { name: 'Подтвердить заявку' }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось получить результат');
  await expect(page.getByText('Событие с сервера')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Подтвердить|^Отклонить/ })).toHaveCount(0);
  expect(patches).toBe(1);
});

test('потеря доступа при принятии решения убирает данные и действия', async ({ page }) => {
  await authorize(page);
  let allowed = true;
  await page.route(`**/api${detailPath}`, (route) => allowed
    ? route.fulfill({ json: sent })
    : route.fulfill({ status: 403 }));
  await page.route(`**/api${detailPath}/status`, (route) => {
    allowed = false;
    return route.fulfill({ status: 403 });
  });
  await page.goto(detailPath);
  await page.getByRole('button', { name: 'Отклонить заявку' }).click();
  await expect(page.getByText('У вас нет доступа к изменению этой заявки.')).toBeVisible();
  await expect(page.getByText('У вас нет доступа к этим заявкам.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'История заявки' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Подтвердить|^Отклонить/ })).toHaveCount(0);
});

for (const width of [390, 1440]) {
  for (const hasDeposit of [false, true]) {
    test(`выдача и возврат ${hasDeposit ? 'с залогом' : 'без залога'} на ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      let role = 'owner';
      await authorize(page);
      await page.route('**/api/auth/me', (route) => route.fulfill({
        json: { id: role === 'owner' ? ownerId : renterId, email: 'test@example.com', name: 'Тест', role: { role_name: role } },
      }));
      let booking: BookingDetail = {
        ...updated('confirmed'),
        deposit_amount: hasDeposit ? sent.deposit_amount : '0.00',
        deposit_status: hasDeposit ? 'pending' : 'none',
      };
      const transitions: string[] = [];
      let release!: () => void;
      const pending = new Promise<void>((resolve) => { release = resolve; });
      await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: booking }));
      await page.route(`**/api${listPath}`, (route) => route.fulfill({ json: [booking] }));
      await page.route(`**/api${detailPath}/status`, async (route) => {
        const status = booking.status === 'confirmed' ? 'active' : 'completed';
        expect(route.request().method()).toBe('PATCH');
        await expectSessionRequest(route, 'request-token');
        expect(route.request().postDataJSON()).toEqual({ to_status: status });
        transitions.push(status);
        await pending;
        booking = {
          ...booking,
          status,
          deposit_status: hasDeposit ? (status === 'active' ? 'held' : 'returned') : 'none',
          status_history: [...booking.status_history, {
            id: crypto.randomUUID(), changed_by: ownerId, from_status: booking.status, to_status: status, comment: `Сервер: ${status}`,
            created_at: status === 'active' ? '2027-03-27T10:00:00Z' : '2027-03-28T10:00:00Z',
          }],
        };
        return route.fulfill({ json: booking });
      });

      await page.goto(detailPath);
      const handoff = page.getByRole('button', { name: hasDeposit ? 'Отметить выдачу и залог' : 'Отметить выдачу', exact: true });
      const returnButton = page.getByRole('button', { name: 'Отметить возврат' });
      const history = page.getByRole('heading', { name: 'История заявки' }).locator('..');
      await expect(page.getByText(hasDeposit ? 'Ожидается залог' : 'Без залога', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(page.getByRole('button', { name: /Отметить получение залога/ })).toHaveCount(0);
      await expect(returnButton).toHaveCount(0);
      await handoff.press('Enter');
      await expect(handoff).toBeDisabled();
      await handoff.press('Enter');
      await expect(history.getByRole('listitem')).toHaveCount(2);
      release();
      await expect(returnButton).toBeVisible();
      await expect(handoff).toHaveCount(0);
      await expect(history.getByRole('listitem').first()).toContainText('Сервер: active');
      await expect(history.getByRole('listitem')).toHaveCount(3);
      await expect(page.getByText('Залог получен', { exact: true })).toHaveCount(hasDeposit ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.reload();
      await expect(returnButton).toBeVisible();
      await expect(handoff).toHaveCount(0);
      await returnButton.click();
      await expect(history.getByRole('listitem').first()).toContainText('Сервер: completed');
      await expect(history.getByRole('listitem')).toHaveCount(4);
      await expect(page.getByText('Залог возвращён', { exact: true })).toHaveCount(hasDeposit ? 1 : 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

      await page.reload();
      await expect(history.getByRole('listitem').first()).toContainText('Завершена');
      await expect(returnButton).toHaveCount(0);
      await page.getByRole('link', { name: 'К входящим заявкам' }).click();
      const requests = page.getByRole(width === 390 ? 'list' : 'table', { name: 'Входящие заявки' });
      const completedStatus = requests.getByText('Завершена', { exact: true });
      await expect(completedStatus).toBeVisible();
      if (width === 1440) {
        expect((await requests.getByRole('link', { name: /Подробнее/ }).boundingBox())!.x)
          .toBe((await completedStatus.boundingBox())!.x);
      }
      role = 'renter';
      await page.goto(detailPath);
      await expect(page.getByRole('link', { name: 'К моим заявкам' })).toBeVisible();
      await expect(history.getByRole('listitem').first()).toContainText('Сервер: completed');
      await expect(page.getByRole('button', { name: /Отметить выдачу|Отметить возврат/ })).toHaveCount(0);
      expect(transitions).toEqual(['active', 'completed']);
    });
  }
}

for (const initial of ['confirmed', 'active'] as const) {
  test(`устаревшее действие для ${initial} исчезает после 409 и перечитывания`, async ({ page }) => {
    await authorize(page);
    let booking: BookingDetail = { ...updated('confirmed'), status: initial };
    let attempts = 0;
    await page.route(`**/api${detailPath}`, (route) => route.fulfill({ json: booking }));
    await page.route(`**/api${detailPath}/status`, (route) => {
      attempts++;
      booking = { ...booking, status: initial === 'confirmed' ? 'active' : 'completed' };
      return route.fulfill({ status: 409 });
    });
    await page.goto(detailPath);
    const stale = page.getByRole('button', { name: initial === 'confirmed' ? /^Отметить выдачу/ : 'Отметить возврат' });
    await stale.click();
    await expect(page.getByRole('alert')).toHaveText('Статус заявки уже изменился на сервере.');
    await expect(page.getByText(booking.status === 'active' ? 'В аренде' : 'Завершена', { exact: true })).toBeVisible();
    await expect(stale).toHaveCount(0);
    await expect(page.getByText('Залог получен', { exact: true })).toHaveCount(0);
    expect(attempts).toBe(1);
  });
}
