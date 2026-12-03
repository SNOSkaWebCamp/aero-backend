import { expect, test, type Page } from '@playwright/test';
import { enterEmailCode, readTestSession } from './authSupport';
import { mockEquipment } from '../dev/mockCatalog';
import { localToday } from '../src/dates';

const password = 'test-password';

async function credentials(page: Page, email = 'demo@example.com') {
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
}

for (const role of ['renter', 'owner'] as const) {
  test(`register, log out and log in as ${role}`, async ({ page }) => {
    const email = `demo-${crypto.randomUUID()}@example.com`;
    await page.goto('/register');
    await page.getByLabel('Имя', { exact: true }).fill('Тест');
    await credentials(page, email);
    if (role === 'owner') {
      await page.getByRole('radio', { name: 'Арендатор' }).focus();
      await page.keyboard.down('ArrowDown');
      await expect(page.getByRole('radio', { name: 'Владелец' })).toBeFocused();
      await page.keyboard.up('ArrowDown');
      await expect(page.getByRole('radio', { name: 'Владелец' })).toBeChecked();
    }
    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    if (role === 'renter') {
      await enterEmailCode(page, '000000');
      await expect(page.getByRole('alert')).toContainText('Неверный код');
      expect(await readTestSession(page)).toBeUndefined();
    }
    const verification = page.waitForRequest(req => req.url().endsWith('/auth/verify'));
    await enterEmailCode(page);
    await expect(page).toHaveURL(role === 'owner' ? '/owner/equipment' : '/');
    expect((await readTestSession(page))?.httpOnly).toBe(true);
    const replay = await page.request.post('/api/auth/verify', {
      data: (await verification).postDataJSON(), headers: { 'X-Aero-Request': '1' },
    });
    expect(replay.status()).toBe(410);
    await page.getByRole('button', { name: 'Аккаунт' }).click();
    await expect(page.getByRole('group', { name: 'Аккаунт' }).getByText(role === 'owner' ? 'Владелец' : 'Арендатор', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Выйти' }).click();
    await expect(page.getByRole('link', { name: 'Войти', exact: true })).toBeVisible();
    expect(await readTestSession(page)).toBeUndefined();
    await page.getByRole('link', { name: 'Войти', exact: true }).click();
    await credentials(page, email);
    await page.getByRole('button', { name: 'Войти' }).click();
    await enterEmailCode(page);
    await expect(page).toHaveURL(role === 'owner' ? '/owner/requests' : '/bookings');
  });
}

test('booking login restores both dates and the booking anchor', async ({ page }) => {
  const today = localToday();
  const card = `/equipment/${mockEquipment[3].id}?from=${today}&to=${today}`;
  const email = `demo-${crypto.randomUUID()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Имя', { exact: true }).fill('Тест');
  await credentials(page, email);
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await enterEmailCode(page);
  await page.getByRole('button', { name: 'Аккаунт' }).click();
  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.goto(card);
  await page.getByRole('link', { name: 'Войти для бронирования' }).click();
  await credentials(page, email);
  await page.getByRole('button', { name: 'Войти' }).click();
  await enterEmailCode(page);
  await expect(page).toHaveURL(card + '#booking');
  await expect(page.locator('#booking')).toContainText(`${today} — ${today}`);
});

for (const width of [390, 1440]) {
  test(`form errors, keyboard and layout at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    await page.goto('/register');
    const nav = page.getByRole('navigation', { name: 'Основная навигация' });
    await expect(nav.getByRole('link', { name: /Войти|Регистрация/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    const name = page.getByLabel('Имя', { exact: true });
    await expect(name).toBeFocused();
    await expect(name).toHaveAccessibleDescription('Укажите имя, чтобы мы знали, как к вам обращаться.');
    await name.fill('Тест');
    await credentials(page);
    await page.route('**/api/auth/register', (route) => route.fulfill({ status: 409 }));
    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    await expect(page.getByLabel('Email', { exact: true })).toHaveAccessibleDescription('Пользователь с таким email уже существует.');

    async function checkLayout() {
      const box = await page.getByRole('region').boundingBox();
      expect(box?.width).toBe(width === 390 ? 358 : 384);
      expect(box?.x).toBe((width - box!.width) / 2);
      expect(box?.y).toBe(width === 390 ? 100 : 148);
      expect((await page.locator('header').boundingBox())?.height).toBe(72);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await checkLayout();
    await page.goto('/login');
    await expect(nav.getByRole('link', { name: /Войти|Регистрация/ })).toHaveCount(0);
    await credentials(page);
    let requests = 0;
    let respond!: () => void;
    const pending = new Promise<void>((resolve) => { respond = resolve; });
    await page.route('**/api/auth/login', async (route) => {
      requests++;
      await pending;
      await route.fulfill({ status: 401 });
    });
    const submit = page.locator('button[type=submit]');
    await submit.click();
    await expect(submit).toBeDisabled();
    await page.getByLabel('Пароль', { exact: true }).press('Enter');
    respond();
    await expect(page.getByRole('alert')).toHaveText('Неверный email или пароль.');
    expect(requests).toBe(1);
    await expect(page.getByLabel('Email', { exact: true })).toHaveValue('demo@example.com');
    await expect(page.getByLabel('Пароль', { exact: true })).toHaveValue('');
    await page.unroute('**/api/auth/login');
    await page.route('**/api/auth/login', (route) => route.fulfill({ status: 503 }));
    await page.getByLabel('Пароль', { exact: true }).fill(password);
    await submit.click();
    await expect(page.getByRole('alert')).toContainText('Сервис авторизации недоступен.');
    await checkLayout();
  });
}

for (const [status, message] of [[410, 'Срок действия кода истёк'], [429, 'Попытки проверки исчерпаны']] as const) {
  test('отказ проверки кода ' + status, async ({ page }) => {
    await page.goto('/register');
    await page.getByLabel('Имя', { exact: true }).fill('Тест');
    await credentials(page, `demo-${crypto.randomUUID()}@example.com`);
    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    await page.route('**/api/auth/verify', route => route.fulfill({ status }));
    await enterEmailCode(page);
    await expect(page.getByRole('alert')).toContainText(message);
    expect(await readTestSession(page)).toBeUndefined();
  });
}

test('сроки, повторная отправка и лимит попыток в mockAuth', async ({ playwright }) => {
  const { createServer } = await import('vite');
  const { mockAuth } = await import('../dev/mockAuth');
  let now = Date.now();
  const server = await createServer({
    configFile: false,
    plugins: [mockAuth(() => now)],
    optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false },
  });
  await server.listen();
  const api = await playwright.request.newContext({
    baseURL: server.resolvedUrls!.local[0], extraHTTPHeaders: { 'X-Aero-Request': '1' },
  });
  try {
    const data = { email: 'clock@example.com', name: 'Тест', role: 'renter', password };
    const register = () => api.post('/api/auth/register', { data });
    const first = await register();
    expect(first.status()).toBe(202);
    const { challenge_id } = await first.json();
    const verify = (code: string) => api.post('/api/auth/verify', { data: { challenge_id, code } });
    const resend = () => api.post('/api/auth/resend', { data: { challenge_id } });
    expect((await resend()).status()).toBe(429);
    now += 300_000;
    expect((await verify('123456')).status()).toBe(410);
    expect((await resend()).status()).toBe(202);
    for (const status of [400, 400, 400, 400, 429]) expect((await verify('123456')).status()).toBe(status);
    expect((await verify('654321')).status()).toBe(429);
    for (let i = 0; i < 3; i++) expect((await register()).status()).toBe(202);
    expect((await register()).status()).toBe(429);
    now += 1_800_000;
    expect((await resend()).status()).toBe(410);
  } finally {
    await api.dispose();
    await server.close();
  }
});
