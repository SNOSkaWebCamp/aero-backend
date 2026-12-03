import { expect, type Page, type Route } from '@playwright/test';

export const expiredSessionCookie = 'aero_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
const challengeId = '10000000-0000-4000-8000-000000000020';
const code = '123456';

export async function setTestSession(page: Page, token: string) {
  await page.context().addCookies([{
    name: 'aero_session', value: token, domain: '127.0.0.1', path: '/', httpOnly: true,
  }]);
}

export async function readTestSession(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((cookie) => cookie.name === 'aero_session');
}

export async function expectSessionRequest(route: Route, token: string) {
  const request = route.request();
  const headers = await request.allHeaders();
  expect(headers.cookie).toContain('aero_session=' + token);
  expect(headers.authorization).toBeUndefined();
  if (request.method() !== 'GET') expect(headers['x-aero-request']).toBe('1');
}

export async function enterEmailCode(page: Page, value = code) {
  await page.getByLabel('Код из письма', { exact: true }).fill(value);
  await page.getByRole('button', { name: 'Подтвердить код', exact: true }).click();
}

export async function mockEmailLogin<T extends { email: string }>(page: Page, profile: T, token: string) {
  await page.route('**/api/auth/me', async (route) => {
    const { cookie } = await route.request().allHeaders();
    return cookie?.includes('aero_session=' + token) ? route.fulfill({ json: profile }) : route.fulfill({ status: 401 });
  });
  await page.route('**/api/auth/login', (route) => route.fulfill({
    status: 202,
    json: {
      challenge_id: challengeId, email: profile.email,
      expires_at: new Date(Date.now() + 300_000).toISOString(),
      resend_at: new Date(Date.now() + 60_000).toISOString(),
    },
  }));
  await page.route('**/api/auth/verify', (route) => {
    expect(route.request().postDataJSON()).toEqual({ challenge_id: challengeId, code });
    expect(route.request().headers()['x-aero-request']).toBe('1');
    return route.fulfill({
      status: 204,
      headers: { 'Set-Cookie': 'aero_session=' + token + '; Path=/; HttpOnly; SameSite=Lax' },
    });
  });
}
