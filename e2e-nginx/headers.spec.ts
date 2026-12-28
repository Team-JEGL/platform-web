import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const CONTROL = 'http://127.0.0.1:19482/test';

interface Seen {
  log: string;
  forwarded: { method: string; url: string; headers: Record<string, string> }[];
}

/** Everything nginx logged and forwarded so far. The marker proves the log has caught up. */
async function seen(request: APIRequestContext): Promise<Seen> {
  const marker = `/assets/${randomUUID()}`;
  await request.get(marker);
  let result: Seen | undefined;
  await expect
    .poll(async () => {
      result = (await (await request.get(`${CONTROL}/seen`)).json()) as Seen;
      return result.log;
    })
    .toContain(marker);
  return result!;
}

const securityHeaders = (referrerPolicy: string) => ({
  'content-security-policy':
    "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'self'; frame-ancestors 'none'",
  'referrer-policy': referrerPolicy,
  'x-content-type-options': 'nosniff',
});

// The router also accepts a trailing slash and other letter case, so those must be covered too.
const verifyPaths = ['/verify', '/verify-email', '/verify/', '/VERIFY', '/Verify-Email/'];
for (const path of verifyPaths) {
  test(`${path} keeps the token out of Referer and the nginx log`, async ({
    page,
    request,
    baseURL,
  }) => {
    const token = `synthetic-${randomUUID()}`;
    const sent: { url: string; referer: Promise<string | null> }[] = [];
    page.on('request', (r) => sent.push({ url: r.url(), referer: r.headerValue('referer') }));

    const response = await page.goto(`${path}?token=${token}`);
    expect(response!.status()).toBe(200);
    expect(response!.headers()).toMatchObject({
      ...securityHeaders('no-referrer'),
      'cache-control': 'no-cache',
    });
    await page.getByRole('button', { name: '이메일 인증하기' }).click();
    await expect(page.getByRole('heading', { name: '이메일을 인증했습니다' })).toBeVisible();
    await page.getByRole('main').getByRole('link', { name: '로그인', exact: true }).click();
    await page.waitForURL('**/api/v1/auth/login**');

    const paths = sent.map(({ url }) => new URL(url).pathname);
    expect(paths).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^\/assets\/.+\.js$/),
        expect.stringMatching(/^\/assets\/.+\.css$/),
        '/api/v1/session',
        '/api/v1/email-verifications',
        '/api/v1/auth/login',
      ]),
    );
    expect((await Promise.all(sent.map(({ referer }) => referer))).filter(Boolean)).toEqual([]);

    const { log, forwarded } = await seen(request);
    expect(log).toContain('"GET /api/v1/session ');
    expect(log).not.toContain(token);
    expect(JSON.stringify(forwarded)).not.toContain(token);
    // web-bff compares Origin on writes, and no-referrer must not turn it into "null".
    const write = forwarded.findLast(({ url }) => url === '/api/v1/email-verifications');
    expect(write!.headers.origin).toBe(baseURL);
  });
}

/** Collects every link target that is ever rendered, even if it is corrected right away. */
async function recordLinks(page: Page) {
  await page.addInitScript(() => {
    const seen = new Set<string>();
    Object.assign(window, { seenLinks: seen });
    new MutationObserver(() => {
      for (const a of document.querySelectorAll('a')) seen.add(a.getAttribute('href') ?? '');
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  return () =>
    page.evaluate(() => [...(window as unknown as { seenLinks: Set<string> }).seenLinks]);
}

const verifyStates = [
  { state: 'before verifying', kind: 'unused', heading: '이메일 인증', links: ['banner'] },
  { state: 'after success', kind: 'accepted', heading: '이메일을 인증했습니다' },
  { state: 'after a failure', kind: 'rejected', heading: '이메일 인증' },
] as const;
for (const path of verifyPaths) {
  for (const { state, kind, heading, ...rest } of verifyStates) {
    test(`${path} keeps the token out of every login link ${state}`, async ({ page, request }) => {
      const links = 'links' in rest ? rest.links : (['banner', 'main'] as const);
      const token = `synthetic-${kind}-${randomUUID()}`;
      const seenLinks = await recordLinks(page);
      const sent: string[] = [];
      page.on('request', (r) => sent.push(r.url()));

      for (const area of links) {
        sent.length = 0;
        await page.goto(`${path}?token=${token}#${token}`);
        const submit = page.getByRole('button', { name: '이메일 인증하기' });
        await expect(submit).toBeVisible();
        if (kind !== 'unused') await submit.click();
        if (kind === 'rejected') await expect(page.getByRole('alert')).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
        expect(new URL(page.url()).href).not.toContain(token);

        const login = (name: 'banner' | 'main') =>
          page.getByRole(name).getByRole('link', { name: '로그인', exact: true });
        await expect(login('banner')).toBeVisible();
        await expect(login('main')).toHaveCount(kind === 'unused' ? 0 : 1);
        await expect(login(area)).toHaveAttribute('href', '/api/v1/auth/login?returnTo=%2F');
        const targets = await seenLinks();
        expect(targets.some((href) => href.includes('/api/v1/auth/login'))).toBe(true);
        expect(targets.join('\n')).not.toContain(token);

        await login(area).click();
        await page.waitForURL('**/api/v1/auth/login**');
        // The page itself was opened with the token; nothing after that may carry it.
        expect(sent[0]).toContain(token);
        expect(sent.slice(1).join('\n')).not.toContain(token);
        expect(sent.at(-1)).toMatch(/\/api\/v1\/auth\/login\?returnTo=%2F$/);
      }

      const { log, forwarded } = await seen(request);
      expect(log).toContain('"GET /api/v1/auth/login?returnTo=%2F ');
      expect(log).not.toContain(token);
      expect(JSON.stringify(forwarded)).not.toContain(token);
    });
  }
}

const callback = '/api/v1/auth/callback';
/** `code` and `state` carry characters whose encoding a rewriting proxy would change. */
const callbackQuery = (id: string) => `code=synthetic-${id}%2B%2F%3D&state=synthetic-${id}%20~&x=`;

test('the login callback reaches web-bff intact and leaves no query in the log', async ({
  request,
}) => {
  const id = randomUUID();
  const url = `${callback}?${callbackQuery(id)}`;
  const response = await request.get(url, {
    headers: {
      Referer: `https://issuer.invalid/authorize?state=${id}`,
      'X-Forwarded-For': '192.0.2.1',
    },
  });
  expect(response.status()).toBe(200);
  expect(response.headers()).toMatchObject(securityHeaders('no-referrer'));
  // What a page left on the callback URL would send, were it to ignore the policy.
  await request.get('/favicon.ico', { headers: { Referer: `http://127.0.0.1:19480${url}` } });
  await request.get('/', { headers: { Referer: `http://127.0.0.1:19480/verify?token=${id}` } });

  const { log, forwarded } = await seen(request);
  expect(log).toContain(`"GET ${callback} HTTP/1.1" 200 `);
  expect(log).toContain('"GET /favicon.ico HTTP/1.1" 200 ');
  expect(log).not.toContain(id);
  const { headers } = forwarded.find((call) => call.url === url)!;
  expect(headers).toMatchObject({
    host: '127.0.0.1',
    'x-forwarded-for': '192.0.2.1, 127.0.0.1',
    'x-forwarded-proto': 'https',
  });
});

test('an unreachable web-bff leaves no callback query in either log', async ({ request }) => {
  const id = randomUUID();
  const other = randomUUID();
  expect((await request.get(`${CONTROL}/bff?up=false`)).ok()).toBe(true);
  try {
    const response = await request.get(`${callback}?${callbackQuery(id)}`);
    expect(response.status()).toBe(502);
    expect(response.headers()).toMatchObject(securityHeaders('no-referrer'));
    expect((await request.get(`/api/v1/session?${other}`)).status()).toBe(502);
  } finally {
    expect((await request.get(`${CONTROL}/bff?up=true`)).ok()).toBe(true);
  }
  const { log } = await seen(request);
  // Shows that the check below would see a leak in the error log.
  expect(log).toMatch(new RegExp(`connect\\(\\) failed [^\\n]*/api/v1/session\\?${other}`));
  expect(log).toContain(`"GET ${callback} HTTP/1.1" 502 `);
  expect(log).not.toContain(id);
});

test('requests refused before routing leave no secret in the log', async ({ request }) => {
  const id = randomUUID();
  const headers = { Cookie: `x=${'a'.repeat(9_000)}` };
  for (const url of [`${callback}?${callbackQuery(id)}`, `/verify?token=${id}`]) {
    expect((await request.get(url, { headers })).status()).toBe(400);
  }
  const long = `${callback}?code=${id}${'a'.repeat(9_000)}`;
  expect((await request.get(long)).status()).toBe(414);
  const { log } = await seen(request);
  expect(log).toContain(`"GET ${callback} HTTP/1.1" 400 `);
  expect(log).toMatch(/" 414 /);
  expect(log).not.toContain(id);
});

test('other pages fall back to the app and keep the same-origin policy', async ({
  page,
  request,
}) => {
  const query = `synthetic-${randomUUID()}`;
  const response = await page.goto(`/explore?query=${query}`);
  expect(response!.status()).toBe(200);
  expect(response!.headers()).toMatchObject({
    ...securityHeaders('same-origin'),
    'cache-control': 'no-cache',
  });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Shows that the checks above would see a leaked Referer.
  const { log, forwarded } = await seen(request);
  expect(log).toMatch(new RegExp(`"GET /assets/[^"]+" 200 [^\\n]*${query}`));
  expect(JSON.stringify(forwarded)).toContain(query);
});

test('assets, errors and proxied answers keep the security headers', async ({ request }) => {
  const html = await (await request.get('/verify')).text();
  expect(html).toBe(await (await request.get('/')).text());
  const script = /\/assets\/[^"]+\.js/.exec(html)![0];
  for (const [path, status] of [
    [script, 200],
    ['/assets/missing.js', 404],
    ['/verify-other', 200],
    ['/api/v1/session', 200],
    ['/api/v1/auth/backchannel-logout', 404],
    ['/api/v1/auth/backchannel-logout?x=/api/v1/auth/callback', 404],
  ] as const) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(status);
    expect(response.headers(), path).toMatchObject(securityHeaders('same-origin'));
  }
  expect((await request.get(script)).headers()['cache-control']).toContain('immutable');
});
