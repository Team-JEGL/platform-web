import { expect, test } from '@playwright/test';
import { contentId } from './support/fixtures';
import { json, mockBff, problem } from './support/mockBff';

test('a visitor gets the landing page and only the session is requested', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
  page.on('pageerror', (error) => errors.push(error.message));
  const bff = await mockBff(page);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('좋아하는 작품을 찾아보세요');
  await expect(page.getByRole('main').getByRole('link', { name: '회원가입' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: '로그인' })).toHaveAttribute(
    'href',
    '/api/v1/auth/login?returnTo=%2F',
  );
  await page.goto(`/contents/${contentId}`);
  await expect(page.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: '로그인' })).toHaveAttribute(
    'href',
    `/api/v1/auth/login?returnTo=%2Fcontents%2F${contentId}`,
  );
  await page.goto('/explore');
  await expect(page.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();

  expect(new Set(bff.calls)).toEqual(new Set(['GET /api/v1/session']));
  expect(errors).toEqual([]);
});

test('the landing page still works while web-bff is down', async ({ page }) => {
  await mockBff(page, {
    overrides: {
      'GET /api/v1/session': (route) => route.fulfill(problem(503, 'DEPENDENCY_UNAVAILABLE')),
    },
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('서비스가 잠시 응답하지 않습니다');
});

async function fillSignup(page: import('@playwright/test').Page) {
  await page.goto('/signup');
  await page.getByLabel('이메일').fill('new@example.com');
  await page.getByLabel('비밀번호', { exact: true }).fill('long enough secret');
  await page.getByLabel('비밀번호 확인').fill('long enough secret');
}

test('sign-up validates, then sends the contract request', async ({ page }) => {
  let sent: unknown;
  let key: string | undefined;
  await mockBff(page, {
    overrides: {
      'POST /api/v1/registrations': (route, request) => {
        sent = request.postDataJSON();
        key = request.headers()['idempotency-key'];
        expect(request.headers()['x-csrf-token']).toBe('csrf');
        return route.fulfill(json(202, { status: 'VERIFICATION_PENDING' }));
      },
    },
  });
  await fillSignup(page);
  await page.getByLabel('비밀번호 확인').fill('different');
  await page.getByRole('button', { name: '가입 신청' }).click();
  await expect(page.getByText('비밀번호가 서로 다릅니다.')).toBeVisible();
  expect(sent).toBeUndefined();

  await page.getByLabel('비밀번호 확인').fill('long enough secret');
  await page.getByRole('button', { name: '가입 신청' }).click();
  await expect(page.getByRole('heading', { name: '메일함을 확인해 주세요' })).toBeVisible();
  await expect(page.getByText('new@example.com')).toBeVisible();
  expect(sent).toEqual({
    email: 'new@example.com',
    password: 'long enough secret',
    locale: 'ko-KR',
  });
  expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
});

test('a resend after an outage reuses the idempotency key', async ({ page }) => {
  const keys: (string | undefined)[] = [];
  await mockBff(page, {
    overrides: {
      'POST /api/v1/registrations': (route, request) => {
        keys.push(request.headers()['idempotency-key']);
        return route.fulfill(problem(503, 'DEPENDENCY_UNAVAILABLE'));
      },
    },
  });
  await fillSignup(page);
  const submit = page.getByRole('button', { name: '가입 신청' });
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('서비스가 잠시 응답하지 않습니다');
  await submit.click();
  await expect.poll(() => keys.length).toBe(2);
  await page.getByLabel('이메일').fill('other@example.com');
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => keys.length).toBe(3);
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
});

test('sign-up and verification never claim success while unrouted', async ({ page }) => {
  await mockBff(page);
  await fillSignup(page);
  await page.getByRole('button', { name: '가입 신청' }).click();
  await expect(page.getByRole('alert')).toContainText('신청은 접수되지 않았습니다');

  await page.goto(`/verify?token=${'t'.repeat(43)}`);
  await page.getByRole('button', { name: '이메일 인증하기' }).click();
  await expect(page.getByRole('alert')).toContainText('인증은 완료되지 않았습니다');
});

for (const path of ['/verify', '/verify-email']) {
  test(`${path} hides the token and sends it only on request`, async ({ page }) => {
    const token = 't'.repeat(43);
    const sent: unknown[] = [];
    await mockBff(page, {
      overrides: {
        'POST /api/v1/email-verifications': (route, request) => {
          sent.push(request.postDataJSON());
          return sent.length === 1
            ? route.fulfill(problem(400, 'AUTH_VERIFICATION_TOKEN_INVALID'))
            : route.fulfill({ status: 204 });
        },
      },
    });
    await page.goto(`${path}?token=${token}`);
    const button = page.getByRole('button', { name: '이메일 인증하기' });
    await expect(button).toBeVisible();
    expect(new URL(page.url()).search).toBe('');
    expect(sent).toEqual([]);
    const headerLogin = page.getByRole('banner').getByRole('link', { name: '로그인' });
    await expect(headerLogin).toHaveAttribute('href', '/api/v1/auth/login?returnTo=%2F');

    await button.click();
    await expect(page.getByRole('alert')).toContainText('만료되었거나 이미 사용되었습니다');
    await button.click();
    await expect(page.getByRole('heading', { name: '이메일을 인증했습니다' })).toBeVisible();
    expect(sent).toEqual([{ token }, { token }]);
    await expect(headerLogin).toHaveAttribute('href', '/api/v1/auth/login?returnTo=%2F');
  });
}

test('a verification page without a token explains what to do', async ({ page }) => {
  await mockBff(page);
  await page.goto('/verify');
  await expect(page.getByRole('alert')).toContainText('메일에 있는 링크를 다시 열어');
});

test('a failed login and an unknown page are explained', async ({ page }) => {
  await mockBff(page);
  await page.goto('/login?error=BFF_LOGIN_FAILED');
  await expect(page.getByRole('alert')).toContainText('로그인을 완료하지 못했습니다');
  await page.goto('/adventure');
  await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeVisible();
});
