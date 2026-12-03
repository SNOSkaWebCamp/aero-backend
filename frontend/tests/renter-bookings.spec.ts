import { bookingTimes, renterId } from './bookingFixtures';
import { expect, test, type Page } from '@playwright/test';
import { enterEmailCode, expectSessionRequest, mockEmailLogin, readTestSession, setTestSession } from './authSupport';
import type { BookingDetail } from '../src/api/types';
import { mockCategories, mockEquipment, mockEquipmentList } from '../dev/mockCatalog';

const item = mockEquipment[0];
const card = `/equipment/${item.id}`;
const renter = { id: renterId, email: 'renter@example.com', name: 'Алексей', role: { role_name: 'renter' } };
const input = { equipment_id: item.id, start_date: '2027-03-27', end_date: '2027-03-28' };
const sent: BookingDetail = {
  ...bookingTimes,
  ...input,
  deposit_status: 'none',
  id: 'fd0d408c-02f4-5f83-ac1d-41e050674adc',
  renter_id: renter.id,
  equipment_title: item.title,
  status: 'sent',
  days: 2,
  price_per_day: '3100.25',
  total_price: '6200.50',
  deposit_amount: '8000.00',
  cancel_reason: null,
  status_history: [{ id: crypto.randomUUID(), changed_by: renterId, from_status: null, to_status: 'sent', comment: null, created_at: '2027-03-27T08:00:00Z' }],
};
const cancelled: BookingDetail = {
  ...sent,
  id: '868c14c4-eaa0-5633-a8fb-1abc5f9db7e1',
  status: 'cancelled',
  cancel_reason: 'expired',
  status_history: [...sent.status_history, {
    id: crypto.randomUUID(), changed_by: null, from_status: 'sent', to_status: 'cancelled', comment: 'Время ожидания истекло.', created_at: '2027-03-27T09:00:00Z',
  }],
};
const listApi = /\/api\/bookings(?:\?.*)?$/;
const detail = `/bookings/${sent.id}`;

async function authorize(page: Page, role = 'renter') {
  await setTestSession(page, 'booking-token');
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { ...renter, role: { role_name: role } } }));
}

for (const width of [390, 1440]) {
  test(`путь из каталога в детали на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2027-03-27T11:00:00Z'));
    await page.route('**/api/equipment?*', (route) => route.fulfill({ json: mockEquipmentList(new URL(route.request().url()).searchParams) }));
    await page.route(`**/api${card}`, (route) => route.fulfill({ json: item }));
    await page.route(`**/api${card}/busy-ranges`, (route) => route.fulfill({ json: [] }));
    await page.route('**/api/categories', (route) => route.fulfill({ json: mockCategories }));
    await mockEmailLogin(page, renter, 'booking-token');
    let created = false;
    await page.route(listApi, async (route) => {
      await expectSessionRequest(route, 'booking-token');
      if (route.request().method() === 'POST') {
        expect(route.request().postDataJSON()).toEqual(input);
        created = true;
        await route.fulfill({ status: 201, json: sent });
      } else {
        expect(route.request().method()).toBe('GET');
        await route.fulfill({ json: created ? [sent] : [] });
      }
    });
    await page.route(`**/api${detail}`, async (route) => {
      await expectSessionRequest(route, 'booking-token');
      return route.fulfill({ json: sent });
    });

    await page.goto('/');
    await page.getByRole('listitem').filter({ hasText: item.title }).getByRole('link', { name: /^Подробнее/ }).click();
    await page.getByRole('button', { name: /^27 марта/ }).click();
    await page.getByRole('button', { name: /^28 марта/ }).click();
    await page.getByRole('link', { name: 'Войти для бронирования' }).click();
    await page.getByLabel('Email', { exact: true }).fill(renter.email);
    await page.getByLabel('Пароль', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await enterEmailCode(page);
    await expect(page).toHaveURL(`${card}?from=${input.start_date}&to=${input.end_date}#booking`);
    await page.getByRole('button', { name: 'Отправить заявку' }).click();
    await page.getByRole('region', { name: 'Заявка отправлена' }).getByRole('link', { name: 'Мои заявки' }).click();

    const view = page.getByRole(width === 390 ? 'list' : 'table', { name: 'Мои заявки' });
    await expect(view).toBeVisible();
    const statusButton = page.getByRole('button', { name: width === 390 ? 'Статусы' : 'Фильтр по статусу', exact: true });
    await expect(statusButton).toHaveCSS('background-color', 'rgb(255, 224, 236)');
    await expect(statusButton).toHaveCSS('color', 'rgb(209, 0, 60)');
    await statusButton.click();
    const statusPanel = page.getByRole('dialog', { name: 'Статус заявки' });
    await expect(statusPanel).toBeVisible();
    const expectedOptions = ['Все', 'Ожидают ответа', 'Отменены', 'В споре'];
    if (width === 390) expectedOptions.push('Активные');
    await expect(statusPanel.getByRole('button')).toHaveText([...expectedOptions, 'Закрыть']);
    if (width === 1440) {
      const triggerBox = (await statusButton.boundingBox())!;
      const popoverBox = (await statusPanel.boundingBox())!;
      expect(popoverBox.width).toBeLessThan(220);
      const closeBox = (await statusPanel.getByRole('button', { name: 'Закрыть' }).boundingBox())!;
      expect(closeBox.x - popoverBox.x).toBeLessThan(24);
      expect(popoverBox.y - (triggerBox.y + triggerBox.height)).toBeCloseTo(8);
      expect(popoverBox.x + popoverBox.width).toBeCloseTo(triggerBox.x + triggerBox.width);
      await page.getByRole('heading', { name: 'Мои заявки' }).click();
      await expect(statusPanel).toBeHidden();
      await statusButton.press('Enter');
    }
    await page.keyboard.press('Escape');
    await expect(statusButton).toBeFocused();
    await expect(view.getByText(/27–28 марта 2027.*2 дня/)).toBeVisible();
    await expect(view.getByText('6 200,5 ₽')).toBeVisible();
    await expect(view.getByText('8 000 ₽')).toBeVisible();
    await expect(view.getByText('Отправлена')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await view.getByRole('link', { name: item.title }).click();
    await expect(page).toHaveURL(detail);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'История заявки' })).toBeVisible();
    await expect(page.getByText('6 200,5 ₽')).toBeVisible();
    await expect(page.getByText('8 000 ₽')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const header = page.getByRole('navigation', { name: 'Основная навигация' });
    const bookingsLink = header.getByRole('link', { name: 'Мои заявки' });
    await expect(bookingsLink).toHaveCSS('font-weight', '700');
    await expect(bookingsLink).toHaveCSS('text-decoration-line', 'none');
    const account = header.getByRole('button', { name: 'Аккаунт' });
    const linkBox = (await bookingsLink.boundingBox())!;
    const accountBox = (await account.boundingBox())!;
    expect(linkBox.x + linkBox.width).toBeLessThan(accountBox.x);
    await expect(header.getByRole('button', { name: 'Выйти' })).toBeHidden();
    await account.press('Enter');
    const panel = header.getByRole('group', { name: 'Аккаунт' });
    await expect(panel.getByText(renter.name)).toBeVisible();
    await expect(panel.getByText('Арендатор', { exact: true })).toBeVisible();
    const panelBox = (await panel.boundingBox())!;
    expect(panelBox.y).toBeGreaterThanOrEqual(accountBox.y + accountBox.height);
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(account).toBeFocused();
    await account.click();
    await panel.getByRole('button', { name: 'Выйти' }).click();
    await expect(page).toHaveURL('/');
    await expect(header.getByRole('link', { name: 'Войти' })).toBeVisible();
    expect(await readTestSession(page)).toBeUndefined();
  });
}

test('фильтр в URL, пустая выдача и история отмены', async ({ page }) => {
  await authorize(page);
  await page.route(listApi, (route) => {
    const filter = new URL(route.request().url()).searchParams.get('status');
    return route.fulfill({ json: filter ? [cancelled].filter((booking) => booking.status === filter) : [sent, cancelled] });
  });
  await page.route(`**/api/bookings/${cancelled.id}`, (route) => route.fulfill({ json: cancelled }));
  await page.goto('/bookings?status=completed');
  await expect(page.getByRole('status')).toHaveText('Заявок с этим статусом нет.');
  const statusButton = page.getByRole('button', { name: 'Фильтр по статусу' });
  const statusDialog = page.getByRole('dialog', { name: 'Статус заявки' });
  await statusButton.click();
  await statusDialog.getByRole('button', { name: 'Отменены' }).click();
  await expect(statusDialog).toBeHidden();
  await expect(page).toHaveURL('/bookings?status=cancelled');
  await page.reload();
  await statusButton.click();
  await expect(statusDialog.getByRole('button', { name: 'Отменены' })).toHaveAttribute('aria-pressed', 'true');
  await statusDialog.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('link', { name: item.title }).click();
  await expect(page.getByText('Отменена автоматически', { exact: true })).toBeVisible();
  const history = page.getByRole('heading', { name: 'История заявки' }).locator('..');
  await expect(history.getByRole('listitem').first()).toContainText('Время ожидания истекло.');
  await expect(history.locator('time').first()).toHaveAttribute('datetime', cancelled.status_history[1].created_at);
  await page.getByRole('link', { name: 'К моим заявкам' }).click();
  await expect(page).toHaveURL('/bookings?status=cancelled');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Статусы', exact: true }).click();
  const activeRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.get('status') === 'active');
  await statusDialog.getByRole('button', { name: 'Активные' }).click();
  await activeRequest;
  await expect(page).toHaveURL('/bookings?status=active');
});

test('загрузка, ошибка и повтор для списка и деталей', async ({ page }) => {
  await authorize(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route(listApi, (route) => route.fulfill({ json: [] }));
  await page.route(listApi, async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  }, { times: 1 });
  await page.goto('/bookings');
  await expect(page.getByRole('status')).toHaveText('Загружаем данные…');
  release();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('status')).toHaveText('У вас пока нет заявок.');

  await page.route(`**/api${detail}`, (route) => route.fulfill({ json: { ...sent, status_history: [] } }));
  await page.route(`**/api${detail}`, (route) => route.fulfill({ json: { ...sent, status_history: null } }), { times: 1 });
  await page.route(`**/api${detail}`, route => route.fulfill({ json: { ...sent, equipment_title: undefined } }), { times: 1 });
  await page.goto(detail);
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByText('Событий пока нет.')).toBeVisible();
  await expect(page.getByText(item.title, { exact: true })).toBeVisible();
});

test('владелец читает доступную заявку, ошибки доступа и отсутствия обработаны', async ({ page }) => {
  await authorize(page, 'owner');
  await page.route(`**/api${detail}`, (route) => route.fulfill({ json: sent }));
  await page.goto(detail);
  await expect(page.getByRole('heading', { name: 'История заявки' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'К входящим заявкам' })).toHaveAttribute('href', '/owner/requests');
  for (const [status, message] of [[403, 'У вас нет доступа'], [404, 'Запрошенные данные не найдены']] as const) {
    await page.route(`**/api${detail}`, (route) => route.fulfill({ status }), { times: 1 });
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(message);
    await expect(page.getByRole('heading', { name: 'История заявки' })).toHaveCount(0);
  }
  const header = page.getByRole('navigation', { name: 'Основная навигация' });
  await expect(header.getByRole('link', { name: 'Входящие заявки' })).toHaveAttribute('href', '/owner/requests');
  await expect(header.getByRole('link', { name: 'Мои объявления' })).toHaveAttribute('href', '/owner/equipment');
  await header.getByRole('button', { name: 'Аккаунт' }).click();
  await header.getByRole('button', { name: 'Выйти' }).click();
  await expect(page).toHaveURL('/');
  await expect(header.getByRole('link', { name: 'Войти' })).toBeVisible();
});
