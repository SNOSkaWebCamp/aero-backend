import { bookingTimes, ownerId, renterId } from './bookingFixtures';
import { expect, test, type Page } from '@playwright/test';
import { expectSessionRequest, setTestSession } from './authSupport';
import type { BookingDetail, Equipment, EquipmentInput } from '../src/api/types';

const ownerPath = '/owner/equipment';
const categories = [{ id: '10000000-0000-4000-8000-000000000002', name: 'Электроинструменты', slug: 'power-tools' }];
const input: EquipmentInput = {
  title: 'Шуруповёрт DeWalt', description: 'Для монтажа и сверления.',
  category_id: categories[0].id, price_per_day: '2000.50', deposit: '0',
};
const equipment: Equipment = {
  ...input, images: [], id: '9e82ceb0-4e34-5f8c-ba48-bb9cdc1536ed', owner_id: ownerId, is_active: true, created_at: '2026-12-01T08:00:00Z',
};
const booking: BookingDetail = {
  ...bookingTimes,
  deposit_status: 'pending', id: '50d1e558-6390-5f8c-a249-7b9e97787eb3', equipment_id: equipment.id, equipment_title: input.title, renter_id: renterId,
  status: 'confirmed', start_date: '2027-03-27', end_date: '2027-03-28', days: 2,
  price_per_day: '1700', total_price: '3400', deposit_amount: '500', cancel_reason: null, status_history: [],
};

async function authorize(page: Page, role = 'owner') {
  await setTestSession(page, 'equipment-token');
  await page.route('**/api/auth/me', (route) => route.fulfill({
    json: { id: role === 'owner' ? ownerId : renterId, email: 'test@example.com', name: 'Тест', role: { role_name: role } },
  }));
}

for (const { width, categoryId } of [
  { width: 390, categoryId: categories[0].id },
  { width: 1440, categoryId: '73e4290f-0b87-4d88-9720-9a8905bb5baf' },
]) {
  test('публикация, скрытие, редактирование и возврат в каталог на ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await authorize(page);
    const category = { ...categories[0], id: categoryId };
    const listingInput = { ...input, category_id: categoryId };
    let listing: Equipment | undefined;
    let writes = 0;
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });

    await page.route('**/api/categories', (route) => route.fulfill({ json: [category] }));
    await page.route('**/api' + ownerPath, async (route) => {
      await expectSessionRequest(route, 'equipment-token');
      if (route.request().method() === 'GET') return route.fulfill({ json: listing ? [listing] : [] });
      expect(route.request().method()).toBe('POST');
      expect(route.request().postDataJSON()).toEqual(listingInput);
      writes++;
      await pending;
      listing = { ...equipment, category_id: categoryId };
      await route.fulfill({ status: 201, json: listing });
    });
    await page.route('**/api' + ownerPath + '/' + equipment.id, async (route) => {
      await expectSessionRequest(route, 'equipment-token');
      if (route.request().method() === 'GET') return route.fulfill({ json: listing });
      expect(route.request().method()).toBe('PATCH');
      const body = route.request().postDataJSON();
      expect(body).toEqual(writes === 1 ? { is_active: false } :
        writes === 2 ? { ...listingInput, price_per_day: '2800', deposit: '5000' } : { is_active: true });
      writes++;
      listing = { ...listing!, ...body };
      return route.fulfill({ json: listing });
    });
    await page.route('**/api/equipment?*', (route) => {
      const items = listing?.is_active ? [listing] : [];
      return route.fulfill({ json: { items, total: items.length, page: 1, size: 12 } });
    });
    await page.route('**/api/equipment/' + equipment.id, (route) =>
      listing?.is_active ? route.fulfill({ json: listing }) : route.fulfill({ status: 404 }));
    await page.route('**/api/bookings/' + booking.id, (route) => route.fulfill({ json: booking }));

    await page.goto(ownerPath);
    await expect(page.getByText('У вас пока нет объявлений.')).toBeVisible();
    await page.getByRole('link', { name: 'Добавить объявление' }).click();
    await expect(page).toHaveURL(ownerPath + '/new');
    const publish = page.locator('button[type=submit]');
    const checkActions = async () => {
      const submitBox = (await publish.boundingBox())!;
      const cancelBox = (await page.getByRole('link', { name: width === 390 ? 'Назад' : 'Отмена' }).boundingBox())!;
      expect(cancelBox.width).toBeGreaterThanOrEqual(100);
      expect(submitBox.width).toBeGreaterThanOrEqual(100);
      expect(submitBox.x - cancelBox.x - cancelBox.width).toBeGreaterThanOrEqual(8);
      expect(width - submitBox.x - submitBox.width).toBeGreaterThanOrEqual(16);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    };
    await expect(publish).toBeDisabled();
    await checkActions();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Выбрать файлы' }).press('Enter'),
    ]);
    await chooser.setFiles({
      name: 'sample.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=', 'base64'),
    });
    const photo = page.getByRole('img', { name: 'sample.png' });
    await expect(photo).toBeVisible();
    await page.getByRole('button', { name: 'Убрать sample.png' }).click();
    await expect(photo).toHaveCount(0);
    await page.getByLabel('Название').fill(input.title);
    await page.getByLabel('Описание').fill(input.description!);
    await page.getByLabel('Категория').selectOption(String(categoryId));
    const price = page.getByLabel('Цена за день');
    const deposit = page.getByLabel('Залог');
    for (const invalid of ['0', '-1', '1.001', '100000000', '1e3']) {
      await price.fill(invalid);
      await price.blur();
      await expect(price).toHaveAttribute('aria-invalid', 'true');
      await expect(publish).toBeDisabled();
    }
    await price.fill('2 000,50');
    for (const invalid of ['-0.01', '10.001', '100000000']) {
      await deposit.fill(invalid);
      await deposit.blur();
      await expect(deposit).toHaveAttribute('aria-invalid', 'true');
      await expect(publish).toBeDisabled();
    }
    await deposit.fill('0');
    await expect(publish).toBeEnabled();
    await checkActions();
    await publish.click();
    await expect(publish).toBeDisabled();
    await expect(page.getByLabel('Название')).toBeDisabled();
    release();

    await expect(page).toHaveURL(ownerPath);
    await expect(page.getByText('Объявление опубликовано.')).toBeVisible();
    await expect(page.getByText(categories[0].name)).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('link', { name: input.title, exact: true })).toBeVisible();
    await page.goto(ownerPath);
    await page.getByRole('button', { name: 'Скрыть', exact: true }).click();
    await expect(page.getByText('Скрыто', { exact: true })).toBeVisible();
    await page.goto('/');
    await expect(page.getByText('Оборудование не найдено.')).toBeVisible();
    await page.goto('/equipment/' + equipment.id);
    await expect(page.getByText(/Оборудование не найдено/)).toBeVisible();

    await page.goto(ownerPath);
    await page.getByRole('link', { name: 'Редактировать' }).click();
    await expect(page.getByLabel('Название')).toHaveValue(input.title);
    await expect(price).toHaveValue(input.price_per_day);
    await expect(deposit).toHaveValue('0');
    await expect(page.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    await price.fill('2800');
    await deposit.fill('5 000');
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByText('Изменения сохранены.')).toBeVisible();
    await expect(page.getByText('Скрыто', { exact: true })).toBeVisible();

    await page.goto('/bookings/' + booking.id);
    await expect(page.getByText('3 400 ₽', { exact: true }).first()).toBeVisible();
    await expect(page.getByText('500 ₽', { exact: true }).first()).toBeVisible();
    await page.goto(ownerPath);
    await page.getByRole('button', { name: 'Показать в каталоге' }).click();
    await expect(page.getByText('Опубликовано', { exact: true })).toBeVisible();
    await page.goto('/');
    await expect(page.getByRole('link', { name: input.title, exact: true })).toBeVisible();
    await expect(page.getByText(/2\s800/)).toBeVisible();
    const filtered = page.waitForRequest((request) =>
      new URL(request.url()).searchParams.get('category_id') === String(categoryId));
    await page.goto('/?category_id=' + categoryId);
    await filtered;
    await expect(page.getByRole('link', { name: input.title, exact: true })).toBeVisible();
    expect(writes).toBe(4);
  });
}

test('загрузка, ошибка, повтор и пустой список объявлений', async ({ page }) => {
  await authorize(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/categories', (route) => route.fulfill({ json: categories }));
  await page.route('**/api' + ownerPath, (route) => route.fulfill({ json: [] }));
  await page.route('**/api' + ownerPath, async (route) => {
    await pending;
    await route.fulfill({ status: 503 });
  }, { times: 1 });
  await page.goto(ownerPath);
  await expect(page.getByText('Загружаем данные…')).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByText('У вас пока нет объявлений.')).toBeVisible();
});

test('ошибка категорий и отклонение формы сохраняют введённые поля', async ({ page }) => {
  await authorize(page);
  await page.route('**/api/categories', (route) => route.fulfill({ json: categories }));
  await page.route('**/api/categories', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.route('**/api' + ownerPath, (route) => route.fulfill({ status: 422 }));
  await page.goto(ownerPath + '/new');
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить');
  await page.getByRole('button', { name: 'Повторить' }).click();
  await page.getByLabel('Название').fill(input.title);
  await page.getByLabel('Категория').selectOption(categories[0].id);
  await page.getByLabel('Цена за день').fill('0,01');
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('alert')).toContainText('Сервер отклонил');
  await expect(page.getByLabel('Название')).toHaveValue(input.title);
  await expect(page.getByLabel('Цена за день')).toHaveValue('0,01');
});

test('редактирование чужого объявления недоступно даже при ошибке проверки на сервере', async ({ page }) => {
  await authorize(page);
  await page.route('**/api/categories', (route) => route.fulfill({ json: categories }));
  await page.route('**/api' + ownerPath + '/' + equipment.id, (route) =>
    route.fulfill({ json: { ...equipment, owner_id: 'another-owner' } }));
  await page.goto(ownerPath + '/' + equipment.id + '/edit');
  await expect(page.getByRole('alert')).toHaveText('У вас нет доступа к этому объявлению.');
  await expect(page.getByLabel('Название')).toHaveCount(0);
});

test('арендатор не может открыть маршруты объявлений владельца', async ({ page }) => {
  await authorize(page, 'renter');
  for (const path of [ownerPath, ownerPath + '/new', ownerPath + '/' + equipment.id + '/edit']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Доступ ограничен' })).toBeVisible();
  }
});
