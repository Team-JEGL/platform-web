import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { mockBff } from './support/mockBff';
import { callbackVariants, secretSuffix, verifyVariants } from './support/pathVariants';
import { searchTexts } from './support/searchTexts';

/** Opens app pages from the server even below /api/v1/, which mockBff would answer itself. */
async function openAsApp(page: Page) {
  const bff = await mockBff(page);
  await page.route('**', (route, request) =>
    request.isNavigationRequest() && !request.url().includes('/api/v1/auth/login')
      ? route.continue()
      : route.fallback(),
  );
  return bff;
}

/** Everything the page could give away: address, router state, storage and link targets. */
const exposed = (page: Page) =>
  page.evaluate(() =>
    JSON.stringify([
      location.href,
      history.state,
      { ...localStorage },
      { ...sessionStorage },
      [...document.querySelectorAll('a')].map((a) => a.href),
    ]),
  );

const variants = [...verifyVariants, ...callbackVariants.filter(({ goes }) => goes !== 'bff')];
for (const { name, path, page: shown } of variants) {
  test(`${path} (${name}) gives up its secrets before the app starts`, async ({
    page,
    baseURL,
  }) => {
    const secret = `synthetic-${randomUUID()}`;
    const requests: string[] = [];
    page.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/api/v1/') && !r.isNavigationRequest()) {
        requests.push(r.url(), JSON.stringify(r.headers()));
      }
    });
    await openAsApp(page);
    const [query, hash] = secretSuffix(secret).slice(1).split('#');

    await page.goto('/signup');
    await page.goto(`${baseURL}${path}?keep=a%20b&${query}#${hash}`);
    const submit = page.getByRole('button', { name: '이메일 인증하기' });
    if (shown === 'verify') {
      await expect(submit).toBeVisible();
      expect(new URL(page.url()).search).toBe('');
    } else {
      await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeVisible();
      expect(new URL(page.url()).search).toBe('?keep=a%20b');
    }
    await expect(page.getByRole('banner').getByRole('link', { name: '로그인' })).toBeVisible();
    expect(await exposed(page)).not.toContain(secret);

    const explained = page.getByRole('heading', { level: 1 });
    await page.reload();
    await expect(explained).toBeVisible();
    await expect(submit).toHaveCount(0);
    expect(await exposed(page)).not.toContain(secret);

    // Inside the app and back, then to another document and back.
    await page.getByRole('banner').getByRole('link', { name: '회원가입' }).click();
    await expect(explained).toHaveText('회원가입');
    await page.goBack();
    await expect(explained).not.toHaveText('회원가입');
    await expect(submit).toHaveCount(0);
    expect(await exposed(page)).not.toContain(secret);
    await page.goto('/login');
    await page.goBack();
    await expect(explained).not.toHaveText('로그인');
    await expect(submit).toHaveCount(0);
    expect(await exposed(page)).not.toContain(secret);

    expect(requests.length).toBeGreaterThan(0);
    expect(requests.join('\n')).not.toContain(secret);
  });
}

test('the token does not outlive the verification page', async ({ page }) => {
  await mockBff(page);
  await page.goto(`/verify?token=synthetic-${randomUUID()}`);
  await expect(page.getByRole('button', { name: '이메일 인증하기' })).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: '회원가입' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('회원가입');
  await page.goBack();
  await expect(page.getByRole('alert')).toContainText('메일에 있는 링크를 다시 열어');
});

test('a secret typed into the fragment of an open page is removed too', async ({ page }) => {
  await mockBff(page);
  const secret = `synthetic-${randomUUID()}`;
  await page.goto('/explore?query=a%20b');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.evaluate((hash) => (window.location.hash = hash), `token=${secret}`);
  await expect.poll(() => page.url()).toMatch(/\/explore\?query=a%20b$/);
  expect(await exposed(page)).not.toContain(secret);
});

test('ordinary queries and the skip link stay as they are', async ({ page, baseURL }) => {
  await mockBff(page);
  const url = `${baseURL}/explore?query=token%20code+state&tag=a%2Fb&sort=title%2Casc&page=2#main`;
  await page.goto(url);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(page.url()).toBe(url);
});

for (const text of searchTexts) {
  test(`the search ${text} survives a reload, a shared address and a login`, async ({ page }) => {
    const searches: (string | null)[] = [];
    page.on('request', (r) => {
      const { pathname, searchParams } = new URL(r.url());
      if (pathname === '/api/v1/contents') searches.push(searchParams.get('query'));
    });
    const bff = await mockBff(page, {
      member: true,
      overrides: {
        'GET /api/v1/auth/login': (route, request) => {
          bff.member = true;
          const location = new URL(request.url()).searchParams.get('returnTo')!;
          return route.fulfill({ status: 302, headers: { location } });
        },
      },
    });
    const box = page.getByRole('searchbox');
    const shown = async () => {
      await expect(box).toHaveValue(text);
      await expect(page.getByRole('main').getByRole('link', { name: /테스트 작품/ })).toBeVisible();
      expect(new URL(page.url()).searchParams.get('query')).toBe(text);
      await expect.poll(() => searches.at(-1)).toBe(text);
      searches.length = 0;
    };

    await page.goto('/explore');
    await box.fill(text);
    await box.press('Enter');
    await expect.poll(() => new URL(page.url()).searchParams.get('query')).toBe(text);
    await shown();
    await page.reload();
    await shown();

    const shared = page.url();
    await page.goto('about:blank');
    await page.goto(shared);
    await shown();

    bff.member = false;
    await page.goto(shared);
    await page.getByRole('main').getByRole('link', { name: '로그인', exact: true }).click();
    await shown();
    expect(page.url()).toBe(shared);
  });
}
