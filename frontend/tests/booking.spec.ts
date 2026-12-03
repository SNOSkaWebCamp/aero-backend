import { bookingTimes, renterId } from './bookingFixtures';
import { expect, test } from '@playwright/test';
import { expectSessionRequest, setTestSession } from './authSupport';
import { mockCategories, mockEquipment } from '../dev/mockCatalog';

const item = mockEquipment[0];
const card = `/equipment/${item.id}`;
const input = { equipment_id: item.id, start_date: '2027-03-27', end_date: '2027-03-28' };
const selection = `${card}?from=${input.start_date}&to=${input.end_date}#booking`;
const renter = { id: renterId, name: 'Арендатор', email: 'renter@example.com', role: { role_name: 'renter' } };
const receipt = {
  ...bookingTimes,
  ...input, deposit_status: 'none', equipment_title: item.title, cancel_reason: null, status_history: [],
  price_per_day: '3100.25', renter_id: renter.id, id: '547f906c-8c12-43c3-992a-2debb177a3b9', status: 'sent',
  days: 2, total_price: '6200.50', deposit_amount: '8000.00',
};
const endpoint = '**/api/bookings';

test.use({ timezoneId: 'Europe/Berlin' });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-27T11:00:00Z'));
  await setTestSession(page, 'booking-test');
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: renter }));
  await page.route('**/api/categories', (route) => route.fulfill({ json: mockCategories }));
  await page.route(`**/api${card}`, (route) => route.fulfill({ json: item }));
  await page.route(`**/api${card}/busy-ranges`, (route) => route.fulfill({ json: [] }));
});

for (const width of [390, 1440]) {
  test(`отправка и подтверждение на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    let requests = 0;
    await page.route(endpoint, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: [receipt] });
        return;
      }
      requests++;
      expect(route.request().method()).toBe('POST');
      await expectSessionRequest(route, 'booking-test');
      expect(route.request().postDataJSON()).toEqual(input);
      await waiting;
      await route.fulfill({ status: 201, json: receipt });
    });

    await page.goto(selection);
    const form = page.getByRole('region', { name: 'Бронирование' });
    await expect(form.getByText('5 000 ₽')).toBeVisible();
    await expect(form.getByText('10 000 ₽')).toBeVisible();
    await form.getByRole('button', { name: 'Отправить заявку' }).click();
    await expect(form.getByRole('button', { name: 'Отправляем заявку…' })).toBeDisabled();
    await expect(form.getByRole('button', { name: 'Отправляем заявку…' })).toHaveCSS('cursor', 'wait');
    await expect(form.getByRole('button', { name: /^27 марта/ })).toBeDisabled();
    await form.locator('form').evaluate((element) => (element as HTMLFormElement).requestSubmit());
    release();
    const confirmation = page.getByRole('region', { name: 'Заявка отправлена' });
    await expect(confirmation.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(confirmation.getByText(/27–28 марта 2027.*2 дня/)).toBeVisible();
    await expect(confirmation.getByText('6 200,5 ₽')).toBeVisible();
    await expect(confirmation.getByText('8 000 ₽')).toBeVisible();
    await expect(confirmation.getByText(/до 24 часов/)).toBeVisible();
    await expect(form).toHaveCount(0);
    const box = (await confirmation.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
    const mark = (await confirmation.locator('[aria-hidden=true]').boundingBox())!;
    expect(mark.width).toBe(48);
    expect(mark.height).toBe(48);
    expect(Math.abs(mark.x + mark.width / 2 - width / 2)).toBeLessThan(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await confirmation.getByRole('link', { name: 'Мои заявки' }).click();
    await expect(page).toHaveURL('/bookings');
    await expect(page.getByRole('heading', { name: 'Мои заявки' })).toBeVisible();
    await expect(page.getByRole('link', { name: item.title })).toBeVisible();
    expect(requests).toBe(1);
  });
}

for (const [status, detail, message] of [
  [409, 'dates_busy', 'Эти даты уже заняты.'],
  [422, [{ loc: ['body'], msg: 'Value error, Максимальный срок аренды — 14 суток' }], 'Сервер отклонил заявку.'],
  [422, 'Нельзя бронировать собственную технику', 'Проверьте данные бронирования.'],
  [404, 'Техника не найдена или недоступна для бронирования', 'Объявление больше недоступно.'],
  [403, 'forbidden', 'Для этого аккаунта бронирование недоступно.'],
] as const) {
  test(`отказ API ${status}: ${message}`, async ({ page }) => {
    await page.route(endpoint, (route) => route.fulfill({ status, json: { detail } }));
    await page.goto(selection);
    const send = page.getByRole('button', { name: 'Отправить заявку' });
    await send.click();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page).toHaveURL(selection);
    await expect(send).toBeDisabled();
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter(key => key.startsWith('aero.booking.pending:')))).toEqual([]);
    if (status === 409 || status === 422) {
      await page.getByRole('button', { name: /^30 марта/ }).click();
      await page.getByRole('button', { name: /^31 марта/ }).click();
      await page.route(endpoint, (route) => route.fulfill({
        status: 201, json: { ...receipt, start_date: '2027-03-30', end_date: '2027-03-31' },
      }));
      await send.click();
      await expect(page.getByRole('heading', { name: 'Заявка отправлена' })).toBeVisible();
    }
  });
}

for (const [name, profile, message] of [
  ['своя техника', { ...renter, id: item.owner_id }, 'Своё оборудование нельзя забронировать.'],
  ['роль владельца', { ...renter, role: { role_name: 'owner' } }, 'Бронирование доступно аккаунту арендатора.'],
] as const) {
  test(`${name}: отправка недоступна`, async ({ page }) => {
    await page.route('**/api/auth/me', (route) => route.fulfill({ json: profile }));
    await page.goto(selection);
    await expect(page.getByText(message)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Отправить заявку' })).toHaveCount(0);
  });
}

test('истёкшая сессия: вход с сохранённым периодом', async ({ page }) => {
  await page.route(endpoint, (route) => route.fulfill({ status: 401 }));
  await page.goto(selection);
  await page.getByRole('button', { name: 'Отправить заявку' }).click();
  await expect(page.getByRole('alert')).toContainText('Сессия истекла.');
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401 }));
  await page.getByRole('button', { name: 'Проверить сессию' }).click();
  await page.getByRole('link', { name: 'Войти для бронирования' }).click();
  expect(new URL(page.url()).searchParams.get('next')).toBe(selection);
});

for (const failure of ['lost', 'timeout', 'server-error', 'invalid-receipt'] as const) {
  test(`неизвестный результат ${failure}: сохранение дат и блокировка повтора`, async ({ page }) => {
    let requests = 0;
    await page.route(endpoint, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({ json: [] });
        return;
      }
      requests++;
      if (failure === 'timeout') return;
      if (failure === 'lost') await route.abort('connectionreset');
      else if (failure === 'server-error') await route.fulfill({ status: 503 });
      else await route.fulfill({ status: 201, json: { ...receipt, deposit_amount: null } });
    });
    await page.goto(selection);
    await page.getByRole('button', { name: 'Отправить заявку' }).click();
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      await expect(page.getByRole('alert')).toContainText('Заявка могла быть создана.', { timeout: 15000 });
      await expect(page).toHaveURL(selection);
      await expect(page.getByRole('button', { name: 'Отправить заявку' })).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Перейти в «Мои заявки»' }).click();
    await expect(page).toHaveURL('/bookings');
    expect(requests).toBe(1);
  });
}
