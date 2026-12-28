import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  callbackVariants,
  pathVariants,
  secretQuery,
  secretSuffix,
  verifyVariants,
} from '../e2e/support/pathVariants';
import { CONTROL, raw, seen } from './support';

const ORIGIN = 'http://127.0.0.1:19480';
const newSecret = () => `synthetic-${randomUUID()}`;
/** Every place in a Referer where a secret can be, for one path. */
const referers = (path: string, secret: string) => [
  `${ORIGIN}${path}${secretSuffix(secret)}`,
  `${ORIGIN}${path}#${secret}`,
  `${ORIGIN}${path}%3Ftoken%3D${secret}`,
  `${ORIGIN}${path};token=${secret}`,
];

async function withoutBff(request: APIRequestContext, run: () => Promise<void>) {
  expect((await request.get(`${CONTROL}/bff?up=false`)).ok()).toBe(true);
  try {
    await run();
  } finally {
    expect((await request.get(`${CONTROL}/bff?up=true`)).ok()).toBe(true);
  }
}

test('no path variant leaves a secret in a log, whether web-bff answers or not', async ({
  request,
}) => {
  const secret = newSecret();
  const statuses = { app: 200, refused: 404, bff: 502 };
  const visit = async (bffUp: boolean) => {
    for (const { path, goes } of pathVariants) {
      const status = await raw(`GET ${path}${secretSuffix(secret)} HTTP/1.1`);
      if (goes !== 'bff' || !bffUp) expect.soft(status, path).toBe(statuses[goes]);
      for (const referer of referers(path, secret)) {
        for (const target of ['/', '/assets/missing.js', '/api/v1/session', path]) {
          await raw(`GET ${target} HTTP/1.1`, { Referer: referer });
        }
      }
    }
  };
  await visit(true);
  await withoutBff(request, () => visit(false));

  const { log, forwarded } = await seen(request);
  // The requests are there, only without the secret.
  expect(log).toContain('"GET //verify HTTP/1.1" 200 ');
  expect(log).toContain('"GET /API/V1/AUTH/CALLBACK HTTP/1.1" 404 ');
  expect(log).toContain('"GET /api/v1/auth//callback HTTP/1.1" 502 ');
  expect(log.split('\n').filter((line) => line.includes(secret))).toEqual([]);
  // Only a callback belongs to web-bff, and it arrives as it was sent.
  const urls = forwarded.map(({ url }) => url).filter((url) => url.includes(secret));
  const callbacks = callbackVariants.filter(({ goes }) => goes === 'bff');
  expect(new Set(urls)).toEqual(new Set(callbacks.map(({ path }) => path + secretSuffix(secret))));
});

test('requests that nginx cannot parse leave nothing of their request line', async ({
  request,
}) => {
  const secret = newSecret();
  const url = `/verify?${secretQuery(secret)}`;
  const long = 'a'.repeat(9_000);
  for (const [line, status, headers] of [
    [`GET ${url} x HTTP/1.1`, 400],
    [`get ${url} HTTP/1.1`, 400],
    [`GET ${url.slice(1)} HTTP/1.1`, 400],
    [`GET /%zz${url} HTTP/1.1`, 400],
    [`GET /../..${url} HTTP/1.1`, 400],
    [`GET ${url}\x01 HTTP/1.1`, 400],
    [`GET ${url} HTTP/9.1`, 505],
    [`GET ${url}${long} HTTP/1.1`, 414],
    [secret, 400],
    [`GET http://user:${secret}@127.0.0.1${url} HTTP/1.1`, 400],
    [`GET ${url} HTTP/1.1`, 400, { Host: 'a b' }],
    [`GET ${url} HTTP/1.1`, 400, { Cookie: long }],
    [`GET / HTTP/1.1`, 400, { Referer: `${ORIGIN}${url}`, Cookie: long }],
    [`GET / HTTP/1.1`, 400, { Referer: `${ORIGIN}${url}${long}` }],
    // Accepted, but unusual.
    [`GET http://127.0.0.1?token=${secret} HTTP/1.1`, 200],
    [`GET / HTTP/1.1`, 200, { Referer: `http://user:${secret}@127.0.0.1/` }],
    [`GET / HTTP/1.1`, 200, { Referer: secret }],
  ] as [string, number, Record<string, string>?][]) {
    expect.soft(await raw(line, headers), line.slice(0, 60)).toBe(status);
  }
  const { log } = await seen(request);
  expect(log).toContain('"- - -" 414 ');
  expect(log.split('\n').filter((line) => line.includes(secret))).toEqual([]);
});

test('an API failure stays visible in both logs', async ({ request }) => {
  const id = randomUUID();
  await withoutBff(request, async () => {
    expect(await raw(`GET /api/v1/contents/${id} HTTP/1.1`, { Referer: `${ORIGIN}/me` })).toBe(502);
    // The access log alone has this one, because an error log entry would quote the Referer.
    const referer = { Referer: `${ORIGIN}/explore?query=${id}` };
    expect(await raw(`GET /api/v1/categories HTTP/1.1`, referer)).toBe(502);
  });
  const { log } = await seen(request);
  expect(log).toMatch(new RegExp(`connect\\(\\) failed [^\\n]*/api/v1/contents/${id}`));
  expect(log).toMatch(
    new RegExp(`"GET /api/v1/contents/${id} HTTP/1.1" 502 .* 502 \\d+\\.\\d+ \\d+\\.\\d+`),
  );
  expect(log).toMatch(/"GET \/api\/v1\/categories HTTP\/1.1" 502 \d+ "[^"]+\/explore" .* 502 /);
});

test('web-bff gets the same request with and without a Referer that is not logged', async ({
  request,
}) => {
  const query = `?query=a%2B%20~&page=1&id=${randomUUID()}`;
  const get = `/api/v1/contents${query}`;
  const headers = { Cookie: '__Host-session=synthetic', 'X-Forwarded-For': '192.0.2.1' };
  const token = `synthetic-rejected-${randomUUID()}`;
  for (const referer of [`${ORIGIN}/explore`, `${ORIGIN}/explore${query}`]) {
    const options = { headers: { ...headers, Referer: referer } };
    const answer = await request.get(get, options);
    expect(answer.status()).toBe(404);
    expect(answer.headers()).toMatchObject({
      'referrer-policy': 'same-origin',
      'x-content-type-options': 'nosniff',
    });
    // The stub answers 400 only when it has read this body.
    const write = { ...options, data: { token } };
    expect((await request.post('/api/v1/email-verifications', write)).status()).toBe(400);
    const large = { ...options, data: { token: token + 'a'.repeat(65_536) } };
    expect((await request.post('/api/v1/email-verifications', large)).status()).toBe(413);
  }
  const { forwarded } = await seen(request);
  const [plain, shortened] = forwarded.filter(({ url }) => url === get);
  expect(plain.headers).toMatchObject({
    host: '127.0.0.1',
    cookie: headers.Cookie,
    'x-forwarded-for': '192.0.2.1, 127.0.0.1',
    'x-forwarded-proto': 'https',
  });
  expect({ ...shortened.headers, referer: '' }).toEqual({ ...plain.headers, referer: '' });
  expect(shortened.headers.referer).toBe(`${ORIGIN}/explore${query}`);
});

test('the internal logout route stays closed in every spelling that reaches it', async ({
  request,
}) => {
  const query = `?x=${randomUUID()}`;
  for (const path of [
    '/api/v1/auth/backchannel-logout',
    '//api/v1/auth/backchannel-logout',
    '/api/v1/auth/%62ackchannel-logout',
    '/x/../api/v1/auth/backchannel-logout',
    '/API/V1/auth/backchannel-logout',
  ]) {
    expect.soft(await raw(`POST ${path}${query} HTTP/1.1`), path).toBe(404);
  }
  const { forwarded } = await seen(request);
  expect(forwarded.filter(({ url }) => url.endsWith(query))).toEqual([]);
});

for (const { name, path, page: shown } of verifyVariants) {
  test(`${path} (${name}) in a browser keeps the secret in the first request only`, async ({
    page,
    request,
  }) => {
    const secret = newSecret();
    await page.goto('/signup');
    await page.goto(`${ORIGIN}${path}${secretSuffix(secret)}`);
    const submit = page.getByRole('button', { name: '이메일 인증하기' });
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(
      shown === 'verify' ? '이메일 인증' : '페이지를 찾을 수 없습니다',
    );
    await expect(submit).toHaveCount(shown === 'verify' ? 1 : 0);
    const state = () => page.evaluate(() => location.href + JSON.stringify(history.state));
    expect(await state()).not.toContain(secret);
    await page.reload();
    await expect(heading).toBeVisible();
    await expect(submit).toHaveCount(0);
    expect(await state()).not.toContain(secret);
    await page.goto('/login');
    await page.goBack();
    await expect(heading).not.toHaveText('로그인');
    await expect(submit).toHaveCount(0);
    expect(await state()).not.toContain(secret);

    const { log, forwarded } = await seen(request);
    expect(log).not.toContain(secret);
    expect(JSON.stringify(forwarded)).not.toContain(secret);
  });
}
