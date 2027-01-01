import { expect, test } from '@playwright/test';
import { contentId, pageOf } from './support/fixtures';
import { json, mockBff, problem } from './support/mockBff';

test('home, search, filters and detail', async ({ page }) => {
  await mockBff(page, { member: true });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('테스트사용자님, 반갑습니다');

  await page.getByRole('searchbox').fill('테스트');
  const search = page.waitForRequest((request) => request.url().includes('query='));
  await page.getByRole('button', { name: '검색' }).click();
  expect(new URL((await search).url()).searchParams.get('query')).toBe('테스트');
  await page.getByLabel('분류').selectOption({ label: '영화' });
  await page.getByLabel('정렬').selectOption({ label: '제목순' });
  const url = new URL(page.url());
  expect(Object.fromEntries(url.searchParams)).toEqual({
    query: '테스트',
    categoryKey: 'movie',
    sort: 'title,asc',
  });

  await page.getByRole('link', { name: '테스트 작품' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '테스트 작품' })).toBeVisible();
  await expect(page).toHaveTitle('테스트 작품 · Ggyaal');
  await expect(page.getByText('2026. 1. 31.').first()).toBeVisible();
  await expect(page.getByText('좋아요 7개')).toBeVisible();
  await expect(page.getByText('테스트 후기입니다.')).toBeVisible();
  await expect(page.getByRole('link', { name: '이어지는 작품' })).toBeVisible();
});

test('an empty catalog and an empty search read differently', async ({ page }) => {
  await mockBff(page, {
    member: true,
    overrides: { 'GET /api/v1/contents': (route) => route.fulfill(json(200, pageOf([]))) },
  });
  await page.goto('/');
  await expect(page.getByText('아직 등록된 콘텐츠가 없습니다.')).toBeVisible();
  await page.goto('/explore');
  await expect(page.getByText('아직 등록된 콘텐츠가 없습니다.')).toBeVisible();
  await page.goto('/explore?query=none');
  await expect(page.getByText('조건에 맞는 콘텐츠가 없습니다.')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: '조건 지우기' }).click();
  await expect(page).toHaveURL(/\/explore$/);
});

test('loading, a failed read and a retry', async ({ page }) => {
  let healthy = false;
  await mockBff(page, {
    member: true,
    overrides: {
      'GET /api/v1/contents': async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return route.fulfill(
          healthy ? json(200, pageOf([])) : problem(503, 'DEPENDENCY_UNAVAILABLE'),
        );
      },
    },
  });
  await page.goto('/explore');
  await expect(page.getByRole('main').getByText('불러오는 중')).toBeAttached();
  await expect(page.getByRole('alert')).toContainText('문의 번호');
  healthy = true;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('아직 등록된 콘텐츠가 없습니다.')).toBeVisible();
});

test('content the viewer cannot see is reported as not found', async ({ page }) => {
  await mockBff(page, { member: true });
  for (const id of ['01a22161-fe80-7000-8000-00000000cfff', 'not-an-id']) {
    await page.goto(`/contents/${id}`);
    await expect(page.getByRole('heading', { name: '콘텐츠를 찾을 수 없습니다' })).toBeVisible();
  }
});

for (const nickname of ['가나', '가나Ab_12345']) {
  test(`saves a ${nickname.length}-character nickname`, async ({ page }) => {
    const bff = await mockBff(page, { member: true });
    await page.goto('/me');
    await page.getByRole('button', { name: '프로필 편집' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('닉네임').fill(nickname);
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(dialog).toBeHidden();
    expect(bff.profile.nickname).toBe(nickname);
  });
}

test('preserves a legacy nickname when editing only the bio', async ({ page }) => {
  const bff = await mockBff(page, { member: true });
  const legacy = 'abcdefghij1234567890';
  bff.profile.nickname = legacy;
  await page.goto('/me');
  const heading = page.getByRole('heading', { name: legacy, exact: true });
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: '프로필 편집' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('닉네임')).toHaveValue(legacy);
  await dialog.getByLabel('소개').fill('새 소개');
  const patch = page.waitForRequest(
    (request) => request.method() === 'PATCH' && request.url().endsWith('/api/v1/me/profile'),
  );
  await dialog.getByRole('button', { name: '저장' }).click();
  expect((await patch).postDataJSON()).toEqual({ bio: '새 소개' });
  await expect(dialog).toBeHidden();
  await expect(heading).toBeVisible();
});

test('edits the profile and handles a conflict without losing input', async ({ page }) => {
  const bff = await mockBff(page, { member: true });
  await page.goto('/me');
  await page.getByRole('button', { name: '프로필 편집' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('2~10자. 바꾸면')).toBeVisible();
  for (const invalid of ['가', '가나다라마바사아자차카', '가!']) {
    await dialog.getByLabel('닉네임').fill(invalid);
    await dialog.getByRole('button', { name: '저장' }).click();
    await expect(dialog.getByText('2~10자를 입력해 주세요')).toBeVisible();
  }
  expect(bff.calls).not.toContain('PATCH /api/v1/me/profile');
  await dialog.getByLabel('닉네임').fill('새닉네임');

  // Another device saves in between.
  bff.revision += 1;
  bff.profile.bio = '다른 기기의 소개';
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog.getByRole('alert')).toContainText('다른 곳에서 프로필이 바뀌었습니다');
  await expect(dialog.getByLabel('닉네임')).toHaveValue('새닉네임');

  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('프로필을 저장했습니다.')).toBeVisible();
  await expect(page.getByRole('heading', { name: '새닉네임' })).toBeVisible();
});

test('language and theme are saved to the account and survive logout', async ({ page }) => {
  const bff = await mockBff(page, { member: true });
  await page.goto('/me');
  const main = page.getByRole('main');
  await main.getByLabel('테마').selectOption({ label: '어둡게' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await main.getByLabel('언어').selectOption({ label: 'English' });
  await expect(page.getByRole('heading', { level: 1, name: 'My profile' })).toBeVisible();
  await expect
    .poll(() => bff.profile.preferences)
    .toMatchObject({ locale: 'en-US', appearanceMode: 'DARK' });

  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByText('You are logged out.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('link', { name: 'Explore' })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('logout is not reported while the session is still alive', async ({ page }) => {
  await mockBff(page, {
    member: true,
    overrides: {
      'POST /api/v1/auth/logout': (route) => route.fulfill(json(200, { redirectTo: 'x' })),
    },
  });
  await page.goto('/');
  await page.getByRole('button', { name: '계정 메뉴' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('alert')).toContainText('로그아웃을 확인하지 못했습니다');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('반갑습니다');
});

for (const { locale, menu, logout, warning, success } of [
  {
    locale: 'ko-KR',
    menu: '계정 메뉴',
    logout: '로그아웃',
    warning: '인증 서버에는 로그인 상태가 남아 있을 수 있습니다',
    success: '로그아웃했습니다.',
  },
  {
    locale: 'en-US',
    menu: 'Account menu',
    logout: 'Log out',
    warning: 'your login may still be active on the authentication server',
    success: 'You are logged out.',
  },
]) {
  test(`an incomplete logout warns instead of reporting success (${locale})`, async ({ page }) => {
    const bff = await mockBff(page, {
      member: true,
      overrides: {
        'POST /api/v1/auth/logout': (route) => {
          bff.member = false;
          return route.fulfill(problem(503, 'BFF_LOGOUT_INCOMPLETE'));
        },
      },
    });
    bff.profile.preferences.locale = locale;
    await page.goto('/me');
    await page.getByRole('button', { name: menu }).click();
    await page.getByRole('button', { name: logout }).click();
    await expect(page.getByRole('alert')).toContainText(warning);
    await expect(page).toHaveURL('/');
    await expect(page.getByText(success)).toHaveCount(0);
    await expect(page.getByText('테스트사용자')).toHaveCount(0);
    expect(bff.calls.filter((call) => call === 'POST /api/v1/auth/logout')).toHaveLength(1);

    // Re-reading the anonymous session does not turn the warning into a success.
    await page.reload();
    await expect(page.getByRole('alert')).toContainText(warning);
    await expect(page.getByText(success)).toHaveCount(0);
  });
}

test('an outage during logout keeps the user logged in and allows another try', async ({
  page,
}) => {
  let down = true;
  const bff = await mockBff(page, {
    member: true,
    overrides: {
      'POST /api/v1/auth/logout': (route) => {
        if (down) return route.fulfill(problem(503, 'DEPENDENCY_UNAVAILABLE'));
        bff.member = false;
        return route.fulfill(json(200, { redirectTo: 'x' }));
      },
    },
  });
  await page.goto('/');
  await page.getByRole('button', { name: '계정 메뉴' }).click();
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('alert')).toContainText('아직 로그인된 상태일 수 있으니');
  await expect(page.getByText('인증 서버')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('반갑습니다');

  down = false;
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('status')).toContainText('로그아웃했습니다.');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('an expired session returns the user to a login prompt', async ({ page }) => {
  const bff = await mockBff(page, { member: true });
  await page.goto('/explore');
  await expect(page.getByRole('link', { name: '테스트 작품' })).toBeVisible();
  bff.member = false;
  await page.getByRole('link', { name: '테스트 작품' }).click();
  await expect(page.getByRole('heading', { name: '로그인이 필요합니다' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: '로그인' })).toHaveAttribute(
    'href',
    `/api/v1/auth/login?returnTo=%2Fcontents%2F${contentId}`,
  );
});

test('no page scrolls sideways at common widths', async ({ page }) => {
  await mockBff(page, { member: true });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ['/', '/explore', `/contents/${contentId}`, '/me']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});
