import { expect, test } from '@playwright/test';
import { mockCategories, mockEquipment } from '../dev/mockCatalog';

const item = mockEquipment[0];
const card = `/equipment/${item.id}`;
const busy = [{ start_date: '2027-03-29', end_date: '2027-03-29' }];

test.use({ timezoneId: 'Europe/Berlin' });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-27T11:00:00Z'));
  await page.route('**/api/categories', (route) => route.fulfill({ json: mockCategories }));
  await page.route(`**/api${card}`, (route) => route.fulfill({ json: item }));
  await page.route(`**/api${card}/busy-ranges`, (route) => route.fulfill({ json: busy }));
});

for (const width of [390, 905, 1440]) {
  test(`выбор дат и возврат после входа на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    await page.route('**/api/auth/login', (route) => route.fulfill({ json: { access_token: 'equipment-test' } }));
    await page.route('**/api/auth/me', (route) => route.fulfill({
      json: { id: 'renter-test', email: 'renter@example.com', name: 'Арендатор', role: { role_name: 'renter' } },
    }));
    await page.goto(card);
    const booking = page.getByRole('region', { name: 'Бронирование' });
    const calendar = booking.getByRole('group', { name: 'Календарь бронирования' });
    const date = (day: number, month = 'марта') => calendar.getByRole('button', { name: new RegExp(`^${day} ${month} 2027`) });
    await expect(page.getByRole('heading', { name: item.title })).toBeVisible();
    await expect(page.getByText(item.description!)).toBeVisible();
    await expect(page.getByText('Электроинструменты')).toBeVisible();
    await expect(page.getByText('Имя владельца не указано.')).toBeVisible();
    await expect(booking).toHaveCSS('width', width === 1440 ? '384px' : '358px');
    const article = (await page.getByRole('article').boundingBox())!;
    const calendarPanel = (await booking.boundingBox())!;
    if (width === 390) expect(calendarPanel.y).toBeGreaterThanOrEqual(article.y + article.height);
    else expect(calendarPanel.x).toBeGreaterThanOrEqual(article.x + article.width);
    const info = await page.locator('article').boundingBox();
    const panel = await booking.boundingBox();
    expect(info && panel && (width === 390 ? panel.y > info.y + info.height : panel.x > info.x + info.width)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(booking.getByText('2 500 ₽ / день')).toBeVisible();
    await expect(booking.getByText('10 000 ₽')).toBeVisible();
    const signIn = booking.getByRole('button', { name: 'Войти для бронирования' });
    await expect(signIn).toBeDisabled();
    await expect(signIn).toHaveCSS('cursor', 'default');

    await expect(date(26)).toHaveAttribute('aria-disabled', 'true');
    await expect(date(29)).toHaveAttribute('aria-disabled', 'true');
    const previousMonth = calendar.getByRole('button', { name: 'Предыдущий месяц' });
    await expect(previousMonth).toBeDisabled();
    await previousMonth.hover();
    await expect(previousMonth).toHaveCSS('cursor', 'default');
    await expect(previousMonth).toHaveCSS('text-decoration-line', 'none');
    await calendar.getByRole('button', { name: 'Следующий месяц' }).focus();
    await page.keyboard.press('Tab');
    await expect(date(27)).toBeFocused();
    await expect(date(27)).toHaveCSS('transition-property', 'color, background-color, border-color');
    const focusColor = await page.getByRole('link', { name: 'Регистрация' }).evaluate((link) => getComputedStyle(link).backgroundColor);
    await expect(date(27)).toHaveCSS('outline-color', focusColor);
    await page.keyboard.press('Enter');
    await expect(date(27)).toHaveCSS('outline-color', focusColor);
    await expect(date(27)).toHaveCSS('outline-style', 'solid');
    await expect(date(27)).toHaveCSS('outline-width', '2px');
    await expect(date(27)).toHaveCSS('outline-offset', '0px');
    await page.keyboard.press('Tab');
    await expect(date(28)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(date(30)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(date(28)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(date(27)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(date(29)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(card + '?from=2027-03-27');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(booking.getByRole('alert')).toHaveText('В выбранном периоде есть занятые дни.');
    await expect(booking.getByRole('button', { name: 'Войти для бронирования' })).toBeDisabled();

    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    await expect(booking.getByText('2 дня')).toBeVisible();
    await expect(booking.getByText('5 000 ₽')).toBeVisible();
    await expect(date(27)).toHaveAttribute('aria-pressed', 'true');
    await expect(date(28)).toHaveAttribute('aria-pressed', 'true');
    await booking.getByRole('link', { name: 'Войти для бронирования' }).click();
    const next = card + '?from=2027-03-27&to=2027-03-28#booking';
    expect(new URL(page.url()).searchParams.get('next')).toBe(next);
    await page.getByLabel('Email', { exact: true }).fill('renter@example.com');
    await page.getByLabel('Пароль', { exact: true }).fill('test-password');
    await page.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(page).toHaveURL(next);
    await expect(booking).toBeFocused();
    await expect(booking.getByText('5 000 ₽')).toBeInViewport();
    await expect(booking.getByRole('link', { name: 'Войти для бронирования' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Мои заявки' })).toBeVisible();

    await date(30).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(card + '?from=2027-03-30#booking');
    await expect(booking.getByText('Начало аренды: 2027-03-30')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(date(31)).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(date(1, 'апреля')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(date(8, 'апреля')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(date(15, 'апреля')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(booking.getByRole('alert')).toHaveText('Выберите период до 14 дней включительно.');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    await expect(booking.getByText('14 дней')).toBeVisible();
    await expect(booking.getByText('35 000 ₽')).toBeVisible();
    await page.goto(card + '?from=2027-03-30&to=2027-03-30#booking');
    await expect(booking.getByText('1 день', { exact: true })).toBeVisible();
  });
}

test('загрузка, повтор карточки и дат, пустые диапазоны и 404', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api${card}`, async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  }, { times: 1 });
  await page.route(`**/api${card}/busy-ranges`, (route) => route.fulfill({ json: [] }));
  await page.route(`**/api${card}/busy-ranges`, (route) => route.fulfill({
    json: [{ start_date: '2027-02-30', end_date: '2027-03-01' }],
  }), { times: 1 });
  await page.goto(card);
  await expect(page.getByRole('status')).toHaveText('Загружаем оборудование…');
  release();
  await expect(page.getByRole('alert')).toHaveText('Не удалось загрузить карточку оборудования.');
  await page.getByRole('button', { name: 'Повторить загрузку карточки' }).click();
  await expect(page.getByRole('heading', { name: item.title })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Не удалось загрузить занятые даты.');
  await expect(page.getByRole('group', { name: 'Календарь бронирования' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Повторить загрузку дат' }).click();
  await expect(page.getByRole('button', { name: /^29 марта/ })).toHaveAttribute('aria-disabled', 'false');

  await page.route('**/api/equipment/missing', (route) => route.fulfill({ status: 404 }));
  await page.goto('/equipment/missing');
  await expect(page.getByRole('heading', { name: 'Оборудование не найдено' })).toBeVisible();
});
