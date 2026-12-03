import { expect, test } from '@playwright/test';
import { enterEmailCode, expiredSessionCookie, mockEmailLogin, readTestSession, setTestSession } from './authSupport';

const protectedUrl = '/bookings?filter=active#list';
const profile = {
  id: '227679e2-f93a-4195-9302-74ebf6b2adcd',
  name: 'Тест',
  email: 'renter@example.com',
  role: { role_id: 1, role_name: 'renter' },
  created_at: '2026-11-30T00:00:00Z',
};

test('401 clears the token and preserves the complete return URL', async ({ page }) => {
  await setTestSession(page, 'test-session');
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 401, headers: { 'Set-Cookie': expiredSessionCookie } }));
  await page.goto(protectedUrl);
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('next')).toBe(protectedUrl);
  expect(await readTestSession(page)).toBeUndefined();
});

test('administrator can sign in and restore the session without opening role-specific sections', async ({ page }) => {
  const admin = {
    ...profile,
    name: 'Тестовый администратор',
    email: 'admin@example.com',
    role: { role_id: 3, role_name: 'admin' },
  };
  await mockEmailLogin(page, admin, 'admin-session');

  await page.goto('/login?next=%2Fowner%2Frequests');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Пароль', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await enterEmailCode(page);
  await expect(page).toHaveURL('/');

  await page.reload();
  await page.getByRole('button', { name: 'Аккаунт' }).click();
  await expect(page.getByRole('group', { name: 'Аккаунт' }).getByText('Администратор', { exact: true })).toBeVisible();
  await page.goto('/owner/requests');
  await expect(page.getByRole('heading', { name: 'Доступ ограничен' })).toBeVisible();
});

for (const failure of ['503', 'offline', 'timeout'] as const) {
  test(`${failure} preserves the session until retry succeeds`, async ({ page }) => {
    await setTestSession(page, 'test-session');
    let available = true;
    await page.route('**/api/auth/me', (route) => {
      if (available) return route.fulfill({ json: profile });
      if (failure === '503') return route.fulfill({ status: 503 });
      if (failure === 'offline') return route.abort('internetdisconnected');
      // Leave the response pending until the client's AbortSignal expires.
    });

    await page.goto(protectedUrl);
    const dashboard = page.getByRole('heading', { name: 'Мои заявки' });
    await expect(dashboard).toBeVisible();
    available = false;
    await page.reload();
    const retry = page.getByRole('button', { name: 'Повторить' });
    await expect(retry).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(protectedUrl);
    expect((await readTestSession(page))?.value).toBe('test-session');

    available = true;
    await retry.click();
    await expect(dashboard).toBeVisible();
    await expect(page).toHaveURL(protectedUrl);
  });
}
