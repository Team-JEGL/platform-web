import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';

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
      result = (await (await request.get('http://127.0.0.1:19481/test/seen')).json()) as Seen;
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
for (const path of ['/verify', '/verify-email', '/verify/', '/VERIFY']) {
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
  ] as const) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(status);
    expect(response.headers(), path).toMatchObject(securityHeaders('same-origin'));
  }
  expect((await request.get(script)).headers()['cache-control']).toContain('immutable');
});
