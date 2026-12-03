import { expect, test } from '@playwright/test';
import { mockBusyRange, mockCategories, mockEquipment, mockEquipmentList } from '../dev/mockCatalog';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/categories', (route) => route.fulfill({ json: mockCategories }));
  await page.route(`**/api/equipment/${mockEquipment[3].id}`, (route) => route.fulfill({ json: mockEquipment[3] }));
  await page.route(`**/api/equipment/${mockEquipment[3].id}/busy-ranges`, (route) => route.fulfill({ json: [] }));
  await page.route('**/api/equipment?*', (route) =>
    route.fulfill({ json: mockEquipmentList(new URL(route.request().url()).searchParams) }),
  );
});

for (const width of [360, 390, 768, 1024]) {
  test(`шапка и поиск каталога на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    const header = page.getByRole('navigation', { name: 'Основная навигация' });
    const logo = (await header.getByRole('link', { name: 'AERO — каталог' }).locator('img').boundingBox())!;
    const login = (await header.getByRole('link', { name: 'Войти', exact: true }).boundingBox())!;
    const registration = (await header.getByRole('link', { name: 'Регистрация' }).boundingBox())!;
    expect(logo.width).toBe(76);
    expect(logo.height).toBe(24);
    expect(logo.x).toBe(width < 768 ? 16 : 24);
    expect(logo.x + logo.width).toBeLessThan(login.x);
    expect(registration.x + registration.width).toBe(width - logo.x);
    const search = page.getByRole('searchbox');
    const searchBox = (await search.boundingBox())!;
    if (width < 768) {
      const filters = (await page.getByRole('button', { name: 'Фильтры' }).boundingBox())!;
      expect(filters.y - searchBox.y - searchBox.height).toBeGreaterThanOrEqual(32);
    } else {
      const illustration = page.getByRole('search').locator('..').locator('img');
      await expect(illustration).toHaveJSProperty('naturalWidth', 117);
      const box = (await illustration.boundingBox())!;
      expect(box.width).toBe(117);
      expect(box.height).toBe(93);
      expect(box.x - searchBox.x - searchBox.width).toBeGreaterThan(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

for (const { width, outcome } of [
  { width: 1440, outcome: 'карточки' },
  { width: 390, outcome: 'карточки' },
  { width: 390, outcome: 'пустая выдача' },
  { width: 1440, outcome: 'ошибка' },
]) {
  test(`скелетоны при медленной первой загрузке: ${outcome}, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    let releaseResponse!: () => void;
    const pendingResponse = new Promise<void>((resolve) => { releaseResponse = resolve; });
    await page.route('**/api/equipment?*', async (route) => {
      await pendingResponse;
      if (outcome === 'ошибка') await route.fulfill({ status: 503 });
      else await route.fallback();
    }, { times: 1 });

    await page.goto(outcome === 'пустая выдача' ? '/?q=нет+такой+техники' : '/');
    const skeletons = page.getByTestId('catalog-skeletons');
    await expect(skeletons).toBeVisible();
    await expect(skeletons.locator('li')).toHaveCount(6);
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('searchbox')).toBeVisible();
    await expect(width === 390
      ? page.getByRole('button', { name: 'Фильтры' })
      : page.getByRole('complementary', { name: 'Фильтры каталога' }),
    ).toBeVisible();
    const placeholder = await skeletons.locator('li').first().boundingBox();
    releaseResponse();
    await expect(skeletons).toHaveCount(0);

    if (outcome === 'карточки') {
      const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: mockEquipment[0].title }) });
      await expect(card).toBeVisible();
      const bounds = await card.boundingBox();
      expect(bounds?.width).toBe(placeholder?.width);
      expect(bounds?.height).toBeCloseTo(placeholder?.height ?? 0, 0);
    } else {
      await expect(page.getByText(outcome === 'ошибка' ? 'Не удалось загрузить каталог.' : 'Оборудование не найдено.')).toBeVisible();
    }
  });
}

test('быстрый первый ответ не показывает скелетоны', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      if (event.animationName === 'catalog-skeleton-in') document.documentElement.dataset.skeletonShown = 'true';
    });
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: mockEquipment[0].title })).toBeVisible();
  await expect(page.getByTestId('catalog-skeletons')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveAttribute('data-skeleton-shown', 'true');
});

test.describe('каталог на 1440 px', () => {
  test.use({ viewport: { width: 1440, height: 1024 } });

  test('фильтры, границы занятости и переход в карточку', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('Найдено 13 объявлений')).toBeVisible();
    await expect(page.getByText('Залог 10 000 ₽')).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveCSS('width', '920px');
    const filters = page.getByRole('complementary', { name: 'Фильтры каталога' });
    await expect(filters).toHaveCSS('width', '240px');
    await filters.getByLabel('Электроинструменты').check();
    await filters.getByLabel('Цена от, ₽').fill('750.50');
    await filters.getByLabel('Цена до, ₽').fill('2500');
    await filters.getByLabel('Дата начала').fill(mockBusyRange.start_date);
    await filters.getByRole('button', { name: 'Применить' }).click();
    await expect(filters.getByText('Выберите дату начала и дату окончания аренды.')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await filters.getByLabel('Дата окончания').fill(mockBusyRange.start_date);
    const filteredRequest = page.waitForRequest((request) => new URL(request.url()).searchParams.has('start_date'));
    await filters.getByRole('button', { name: 'Применить' }).click();
    expect(Object.fromEntries(new URL((await filteredRequest).url()).searchParams)).toEqual({
      category_id: mockCategories[0].id, min_price: '750.50', max_price: '2500',
      start_date: mockBusyRange.start_date, end_date: mockBusyRange.start_date, page: '1', size: '6',
    });
    await expect(page.getByText('Найдено 2 объявления')).toBeVisible();
    await expect(page.getByRole('heading', { name: mockEquipment[0].title })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
    await expect(page.getByRole('heading', { name: mockEquipment[10].title })).toBeVisible();
    await page.getByRole('link', { name: `Подробнее: ${mockEquipment[3].title}` }).click();
    await expect(page).toHaveURL(new RegExp(`/equipment/${mockEquipment[3].id}\\?from=${mockBusyRange.start_date}&to=${mockBusyRange.start_date}$`));
    await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
    await page.goBack();
    await expect(filters.getByLabel('Электроинструменты')).toBeChecked();
    await expect(filters.getByLabel('Дата начала')).toHaveValue(mockBusyRange.start_date);
    await expect(page.getByText('Найдено 2 объявления')).toBeVisible();
  });

  test('загрузка, независимые ошибки списка и категорий, повтор и пустой результат', async ({ page }) => {
    let completeList!: () => void;
    const releaseList = new Promise<void>((resolve) => { completeList = resolve; });
    await page.route('**/api/equipment?*', async (route) => {
      await releaseList;
      await route.fulfill({ status: 503 });
    }, { times: 1 });
    await page.route('**/api/categories', (route) => route.fulfill({ status: 503 }), { times: 1 });

    await page.goto('/');
    await expect(page.getByText('Загружаем оборудование…')).toBeVisible();
    await expect(page.getByText('Не удалось загрузить категории.')).toBeVisible();
    completeList();
    await expect(page.getByText('Не удалось загрузить каталог.')).toBeVisible();
    await page.getByRole('button', { name: 'Повторить', exact: true }).click();
    await expect(page.getByText('Найдено 13 объявлений')).toBeVisible();
    await expect(page.getByText('Не удалось загрузить категории.')).toBeVisible();
    await page.getByRole('button', { name: 'Повторить загрузку категорий' }).click();
    await expect(page.getByRole('checkbox', { name: 'Генераторы' })).toBeVisible();

    await page.getByRole('searchbox').fill('нет такой техники');
    await expect(page.getByText('Оборудование не найдено.')).toBeVisible();
    await expect(page.getByText('Найдено 0 объявлений')).toBeVisible();
    await page.getByRole('button', { name: 'Очистить поиск' }).click();
    await expect(page.getByText('Найдено 13 объявлений')).toBeVisible();
  });

  test('опоздавший ответ не заменяет выдачу нового поиска', async ({ page }) => {
    await page.addInitScript(() => {
      const fetchWithSignal = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        if (typeof input !== 'string' || new URL(input, location.href).searchParams.get('page') !== '2') {
          return fetchWithSignal(input, init);
        }
        // Simulate a transport that delivers the response even after cancellation.
        init?.signal?.addEventListener('abort', () => { document.documentElement.dataset.oldAborted = 'true'; });
        const response = await fetchWithSignal(input, { ...init, signal: undefined });
        const readJson = response.json.bind(response);
        response.json = async () => {
          const data = await readJson();
          requestAnimationFrame(() => { document.documentElement.dataset.oldDelivered = 'true'; });
          return data;
        };
        return response;
      };
    });
    let releaseOld!: () => void;
    const holdOld = new Promise<void>((resolve) => { releaseOld = resolve; });
    await page.route('**/api/equipment?*', async (route) => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get('page') !== '2') return route.fallback();
      await holdOld;
      await route.fulfill({ json: mockEquipmentList(params) });
    });

    await page.setViewportSize({ width: 390, height: 600 });
    const oldRequest = page.waitForRequest(request => new URL(request.url()).searchParams.get('page') === '2');
    await page.goto('/?page=99');
    await expect(page.getByRole('heading', { name: mockEquipment[0].title })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await oldRequest;
    await page.getByRole('searchbox').fill('makita');
    await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
    await expect(page.getByText('Найдено 1 объявление')).toBeVisible();
    await expect(page).toHaveURL(/\?q=makita$/);
    await expect(page.locator('html')).toHaveAttribute('data-old-aborted', 'true');
    releaseOld();
    await expect(page.locator('html')).toHaveAttribute('data-old-delivered', 'true');
    await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
    await expect(page.getByRole('heading', { name: mockEquipment[0].title })).toHaveCount(0);
    await expect(page.getByText('Найдено 1 объявление')).toBeVisible();
  });
});

test.describe('каталог на 390 px', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('панель фильтров, черновик, валидация и сброс с сохранением поиска', async ({ page }) => {
    await page.goto('/?q=генератор');
    await expect(page.getByRole('searchbox')).toHaveCSS('width', '358px');
    await expect(page.getByRole('heading', { name: mockEquipment[2].title })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Подробнее/ })).toHaveCount(2);
    const trigger = page.getByRole('button', { name: /^Фильтры/ });
    const dialog = page.getByRole('dialog', { name: 'Фильтры' });
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveCSS('width', '330px');
    await dialog.getByRole('checkbox', { name: 'Генераторы' }).check();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page).not.toHaveURL(/category_id/);

    await trigger.click();
    await expect(dialog.getByRole('checkbox', { name: 'Генераторы' })).not.toBeChecked();
    await dialog.getByRole('checkbox', { name: 'Генераторы' }).check();
    await dialog.getByRole('checkbox', { name: 'Другое' }).check();
    await dialog.getByLabel('Цена от, ₽').fill('2000');
    await dialog.getByLabel('Цена до, ₽').fill('1500');
    await dialog.getByRole('button', { name: 'Применить' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Цена «от» не может быть выше цены «до».');
    await dialog.getByLabel('Цена от, ₽').fill('');
    await dialog.getByRole('button', { name: 'Применить' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`category_id=${mockCategories[3].id}&category_id=${mockCategories[4].id}&max_price=1500`));
    await expect(page.getByRole('heading', { name: mockEquipment[8].title })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Подробнее/ })).toHaveCount(1);

    await trigger.click();
    await expect(dialog.getByLabel('Цена до, ₽')).toHaveValue('1500');
    await dialog.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('searchbox')).toHaveValue('генератор');
    await expect(page.getByRole('link', { name: /^Подробнее/ })).toHaveCount(2);
    await expect(page).not.toHaveURL(/category_id|max_price/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});

test('Tab и Enter открывают фильтры, карточку и возвращают фокус в содержание', async ({ page }) => {
  await page.setViewportSize({ width: 479, height: 660 });
  await page.goto('/');
  await expect(page.getByText('Найдено 13 объявлений')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'К содержимому' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('searchbox')).toBeFocused();
  await page.keyboard.type('Makita');
  await expect(page.getByText('Найдено 1 объявление')).toBeVisible();
  await page.keyboard.press('Tab');
  const filters = page.getByRole('button', { name: 'Фильтры' });
  await expect(filters).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Закрыть фильтры' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('checkbox', { name: 'Электроинструменты' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(filters).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: mockEquipment[3].title, exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /Назад в каталог/ })).toBeFocused();
});

for (const width of [390, 1120]) {
  test(`цена и календарь в фильтрах на ${width} px`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(2027, 2, 27, 12));
    const height = width === 390 ? 650 : 780;
    await page.setViewportSize({ width, height });
    await page.goto('/');
    if (width === 390) await page.getByRole('button', { name: 'Фильтры' }).press('Enter');
    const filters = width === 390 ? page.getByRole('dialog', { name: 'Фильтры', exact: true }) :
      page.getByRole('complementary', { name: 'Фильтры каталога' });

    const price = filters.getByLabel('Цена от, ₽');
    await price.fill('500');
    await price.press('ArrowUp');
    await expect(price).toHaveValue('501');
    await price.press('ArrowDown');
    await expect(price).toHaveValue('500');
    await price.fill('500.50');
    await price.press('ArrowUp');
    await expect(price).toHaveValue(/^501\.50?$/);
    await price.press('ArrowDown');
    await expect(price).toHaveValue(/^500\.50?$/);
    await price.fill('500');

    const start = filters.getByRole('button', { name: 'Выбрать дату начала' });
    await start.press('Enter');
    const calendar = filters.getByRole('dialog', { name: 'Выбрать дату начала' });
    await expect(calendar).toBeVisible();
    const bounds = (await calendar.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(height);
    await page.keyboard.press('Tab');
    await expect(calendar.getByRole('button', { name: 'Следующий месяц' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(calendar.getByRole('button', { name: /^27 марта 2027/ })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await expect(calendar).toBeHidden();
    await expect(start).toBeFocused();
    await expect(filters.getByLabel('Дата начала', { exact: true })).toHaveValue('2027-03-28');

    await filters.getByRole('button', { name: 'Выбрать дату окончания' }).press('Enter');
    const end = filters.getByRole('dialog', { name: 'Выбрать дату окончания' });
    await expect(end.getByRole('button', { name: /^27 марта 2027/ })).toHaveAttribute('aria-disabled', 'true');
    await end.getByRole('button', { name: /^29 марта 2027/ }).press('Enter');
    await expect(filters.getByLabel('Дата окончания', { exact: true })).toHaveValue('2027-03-29');
    await filters.getByRole('button', { name: 'Применить' }).press('Enter');
    await expect(page).toHaveURL(/min_price=500&start_date=2027-03-28&end_date=2027-03-29/);
  });
}

test('старая категория сохраняет остальные фильтры', async ({ page }) => {
  const request = page.waitForRequest(req => req.url().includes('/api/equipment?'));
  await page.goto('/?page=99&category_id=1&category_id=' + mockCategories[0].id + '&max_price=1000');
  const params = new URL((await request).url()).searchParams;
  expect(params.getAll('category_id')).toEqual([mockCategories[0].id]);
  expect(params.get('max_price')).toBe('1000');
  await expect(page.getByRole('heading', { name: mockEquipment[3].title })).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`догрузка, повтор и возврат из карточки на ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 400 });
    const requests: number[] = [];
    await page.route('**/api/equipment?*', async route => {
      const number = Number(new URL(route.request().url()).searchParams.get('page'));
      requests.push(number);
      if (number === 2 && requests.length === 2) return route.fulfill({ status: 503 });
      return route.fallback();
    });
    const cards = page.getByRole('link', { name: /^Подробнее/ });
    await page.goto('/');
    await expect(cards).toHaveCount(6);
    await cards.first().focus();
    const scrollDown = () => page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await scrollDown();
    const retry = page.getByRole('button', { name: 'Повторить', exact: true });
    await expect(retry).toBeVisible();
    await expect(cards.first()).toBeFocused();
    await expect(cards).toHaveCount(6);
    await retry.press('Enter');
    await expect(cards).toHaveCount(12);
    await expect(cards.first()).toHaveAccessibleName(`Подробнее: ${mockEquipment[0].title}`);
    await scrollDown();
    await expect(cards).toHaveCount(13);
    const category = page.getByText(mockCategories[0].name, { exact: true }).last();
    await expect(category).toBeVisible();
    const lastCard = cards.last();
    const readPosition = () => lastCard.evaluate((link) => ({
      scroll: scrollY,
      top: Math.round(link.getBoundingClientRect().top),
    }));
    await lastCard.scrollIntoViewIfNeeded();
    const position = await readPosition();
    expect(position.scroll).toBeGreaterThan(0);
    await lastCard.click();
    await expect(page).toHaveURL(/equipment\//);
    let releaseCategories!: () => void;
    const delayedCategories = new Promise<void>((resolve) => { releaseCategories = resolve; });
    await page.route('**/api/categories', async (route) => {
      await delayedCategories;
      await route.fallback();
    }, { times: 1 });
    const categoriesRequest = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/categories');
    try {
      await page.goBack();
      await categoriesRequest;
      await expect(cards).toHaveCount(13);
      await expect(category).toHaveCount(0);
      await expect.poll(readPosition).toEqual(position);
    } finally {
      releaseCategories();
    }
    await expect(category).toBeVisible();
    await expect.poll(readPosition).toEqual(position);
    expect(requests).toEqual([1, 2, 2, 3]);
  });
}
