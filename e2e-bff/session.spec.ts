import { expect, test, type Page } from '@playwright/test';

const SERVICES = 'http://127.0.0.1:19200';
const VERIFY_TOKEN = 'integration-only-verification-token-000000';
const relaysRegistration = process.env.BFF_RELAYS_REGISTRATION === 'true';
const endsAuthSession = process.env.BFF_ENDS_AUTH_SESSION === 'true';

async function logIn(page: Page, from = '/') {
  await page.goto(from);
  await page.getByRole('main').getByRole('link', { name: '로그인', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Test issuer' })).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
}

test('login returns to the page, content loads, profile saves, logout ends the session', async ({
  page,
  context,
}) => {
  await logIn(page, '/explore?sort=title%2Casc');
  await expect(page).toHaveURL(/\/explore\?sort=title%2Casc$/);
  await expect(page.getByRole('link', { name: '통합 테스트 작품' })).toBeVisible();

  const cookie = (await context.cookies()).find(({ name }) => name === '__Host-session');
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' });
  const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(stored).not.toMatch(/csrf|token|eyJ/i);

  await page.getByRole('link', { name: '통합 테스트 작품' }).click();
  await expect(page.getByText('실제 BFF를 거쳐 온 테스트 설명입니다.')).toBeVisible();
  await expect(page.getByText('아직 볼 수 있는 후기가 없습니다.')).toBeVisible();

  await page.getByRole('link', { name: '내 프로필' }).first().click();
  await page.getByRole('button', { name: '프로필 편집' }).click();
  await page.getByRole('dialog').getByLabel('소개').fill('통합 테스트에서 저장');
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('프로필을 저장했습니다.')).toBeVisible();
  await page.getByRole('main').getByLabel('언어').selectOption({ label: 'English' });
  await expect
    .poll(async () => (await (await page.request.get('/api/v1/me/profile')).json()).preferences)
    .toMatchObject({ locale: 'en-US' });
  await page.getByRole('main').getByLabel('Language').selectOption({ label: '한국어' });
  const theme = page.waitForResponse((response) => response.request().method() === 'PATCH');
  await page.getByRole('main').getByLabel('테마').selectOption({ label: '어둡게' });
  expect((await theme).status()).toBe(200);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByText('통합 테스트에서 저장')).toBeVisible();

  await page.getByRole('button', { name: '계정 메뉴' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByText('로그아웃했습니다.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const ended = await (await page.request.get(`${SERVICES}/test/ended-sessions`)).json();
  expect(ended).toBe(endsAuthSession ? 1 : 0);
  const session = await (await page.request.get('/api/v1/session')).json();
  expect(session).toMatchObject({ authenticated: false, user: null });
  expect((await page.request.get('/api/v1/me/profile')).status()).toBe(401);

  await context.addCookies([cookie!]);
  expect((await page.request.get('/api/v1/me/profile')).status()).toBe(401);
});

test('a search that looks like a secret survives a real login and a reload', async ({ page }) => {
  for (const text of ['HTTP code=404', 'a&code=1', '?token=x', '100% a+b']) {
    await page.context().clearCookies();
    const address = `/explore?${new URLSearchParams({ query: text })}`;
    await logIn(page, address);
    for (const again of [false, true]) {
      if (again) await page.reload();
      await expect(page.getByRole('searchbox')).toHaveValue(text);
      const { pathname, search } = new URL(page.url());
      expect(pathname + search).toBe(address);
    }
  }
});

test('a logout that auth-service does not confirm is not reported as done', async ({
  page,
  request,
}) => {
  test.skip(!endsAuthSession, 'This web-bff does not end the auth-service session.');
  await request.get(`${SERVICES}/test/logout-fails?value=true`);
  try {
    await logIn(page, '/me');
    await page.getByRole('button', { name: '계정 메뉴' }).click();
    const answer = page.waitForResponse('**/api/v1/auth/logout');
    await page.getByRole('button', { name: '로그아웃' }).click();
    expect((await answer).status()).toBe(503);
    expect(await (await answer).json()).toMatchObject({ code: 'BFF_LOGOUT_INCOMPLETE' });
    await expect(page.getByRole('alert')).toContainText('인증 서버에는 로그인 상태가 남아');
    await expect(page.getByText('로그아웃했습니다.')).toHaveCount(0);
    const session = await (await page.request.get('/api/v1/session')).json();
    expect(session).toMatchObject({ authenticated: false, user: null });
  } finally {
    await request.get(`${SERVICES}/test/logout-fails?value=false`);
  }
});

test('an empty catalog is explained', async ({ page, request }) => {
  await request.get(`${SERVICES}/test/empty?value=true`);
  try {
    await logIn(page);
    await expect(page.getByText('아직 등록된 콘텐츠가 없습니다.')).toBeVisible();
    await page.goto('/explore');
    await expect(page.getByText('아직 등록된 콘텐츠가 없습니다.')).toBeVisible();
  } finally {
    await request.get(`${SERVICES}/test/empty?value=false`);
  }
});

test('a login refused by the issuer comes back with an explanation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('main').getByRole('link', { name: '로그인', exact: true }).click();
  await page.getByRole('link', { name: 'Deny' }).click();
  await expect(page.getByRole('alert')).toContainText('로그인을 완료하지 못했습니다');
});

test('a write after logging in again elsewhere renews CSRF by itself', async ({
  page,
  context,
}) => {
  await logIn(page, '/me');
  await expect(page.getByRole('button', { name: '프로필 편집' })).toBeVisible();
  const other = await context.newPage();
  await other.goto('/api/v1/auth/login?returnTo=%2F');
  await other.getByRole('link', { name: 'Continue' }).click();
  await expect(other.getByRole('button', { name: '계정 메뉴' })).toBeVisible();

  await page.getByRole('button', { name: '프로필 편집' }).click();
  await page.getByRole('dialog').getByLabel('소개').fill('다시 로그인한 뒤 저장');
  await page.getByRole('dialog').getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('프로필을 저장했습니다.')).toBeVisible();
});

test('the proxy keeps the internal logout route closed and sends security headers', async ({
  request,
}) => {
  const internal = await request.post('/api/v1/auth/backchannel-logout');
  expect(internal.status()).toBe(404);
  const page = await request.get('/me');
  expect(page.headers()['content-security-policy']).toContain("default-src 'self'");
  expect(page.headers()['cache-control']).toBe('no-cache');
});

test('sign-up and email verification', async ({ page, request }) => {
  await page.goto('/signup');
  await page.getByLabel('이메일').fill('new@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('long enough secret');
  await page.getByLabel('비밀번호 확인').fill('long enough secret');
  await page.getByRole('button', { name: '가입 신청' }).click();
  if (!relaysRegistration) {
    await expect(page.getByRole('alert')).toContainText('신청은 접수되지 않았습니다');
    return;
  }
  await expect(page.getByRole('heading', { name: '메일함을 확인해 주세요' })).toBeVisible();
  expect(await (await request.get(`${SERVICES}/test/registrations`)).json()).toEqual([
    'new@example.com',
  ]);

  await page.goto('/verify?token=wrong-but-long-enough-token');
  await page.getByRole('button', { name: '이메일 인증하기' }).click();
  await expect(page.getByRole('alert')).toContainText('만료되었거나 이미 사용되었습니다');
  await page.goto(`/verify?token=${VERIFY_TOKEN}`);
  await page.getByRole('button', { name: '이메일 인증하기' }).click();
  await expect(page.getByRole('heading', { name: '이메일을 인증했습니다' })).toBeVisible();
});
