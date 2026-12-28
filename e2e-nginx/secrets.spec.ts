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

for (const { failure, control, status, detail } of [
  { failure: 'is down', control: 'up', status: 502, detail: 'connect\\(\\) failed' },
  { failure: 'does not answer', control: 'answers', status: 504, detail: 'upstream timed out' },
]) {
  test(`when web-bff ${failure}, only a request without a query gets an error log entry`, async ({
    request,
  }) => {
    const secret = newSecret();
    const id = randomUUID();
    const queries = [
      `/api/v1/session?code=${secret}&state=${secret}`,
      `/api/v1/session?any-name=${secret}`,
      `/api/v1/session?${secret}`,
      `/api/v1/me/profile?x=${secret}`,
      `/api/v1/profiles/${id}/image?v=${secret}`,
      // nginx resolves this to a listed route, but quotes it as it was sent.
      `/x;token=${secret}/../api/v1/session`,
    ];
    expect((await request.get(`${CONTROL}/bff?${control}=false`)).ok()).toBe(true);
    try {
      const plain = [`contents/${id}`, `profiles/${id}/image`].map((path) => `/api/v1/${path}`);
      const urls = [...queries, ...plain];
      const statuses = await Promise.all(urls.map((url) => raw(`GET ${url} HTTP/1.1`)));
      expect.soft(statuses).toEqual(urls.map(() => status));
      const [quiet, detailed] = await Promise.all([
        request.get(`/api/v1/session?x=${secret}`),
        request.get('/api/v1/session'),
      ]);
      for (const answer of [quiet, detailed]) {
        expect(answer.status()).toBe(status);
        expect(answer.headers()).toMatchObject({
          'content-security-policy': expect.stringContaining("default-src 'self'"),
          'referrer-policy': 'same-origin',
          'x-content-type-options': 'nosniff',
        });
      }
    } finally {
      expect((await request.get(`${CONTROL}/bff?${control}=true`)).ok()).toBe(true);
    }
    const { log, forwarded } = await seen(request);
    expect(log.split('\n').filter((line) => line.includes(secret))).toEqual([]);
    for (const path of [`contents/${id}`, `profiles/${id}/image`]) {
      expect(log).toMatch(new RegExp(`${detail}[^\\n]*"GET /api/v1/${path} `));
    }
    expect(log).toMatch(
      new RegExp(`"GET /api/v1/session HTTP/1.1" ${status} .* ${status} \\d+\\.\\d+ \\d+\\.\\d+`),
    );
    if (control === 'answers') {
      expect(forwarded.map(({ url }) => url)).toEqual(
        expect.arrayContaining(queries.filter((url) => url.startsWith('/api/'))),
      );
    }
  });
}

test('a body that is too large is refused without an error log entry for the query', async ({
  request,
}) => {
  const secret = newSecret();
  const path = '/api/v1/email-verifications';
  const data = 'a'.repeat(65_537);
  expect((await request.post(`${path}?token=${secret}`, { data })).status()).toBe(413);
  const headers = { Referer: `${ORIGIN}/verify?token=${secret}` };
  expect((await request.post(path, { data, headers })).status()).toBe(413);
  const { log } = await seen(request);
  expect(log).toContain(`"POST ${path} HTTP/1.1" 413 `);
  expect(log).not.toContain(secret);
});

test('the access log takes only addresses from X-Forwarded-For and no user name', async ({
  request,
}) => {
  const secret = newSecret();
  const path = () => `/api/v1/contents/${randomUUID()}`;
  const basic = Buffer.from(`${secret}:x`).toString('base64');
  const cases = [
    ['192.0.2.1', '192.0.2.1'],
    ['192.0.2.1, 2001:db8::1,::ffff:192.0.2.7', '192.0.2.1, 2001:db8::1,::ffff:192.0.2.7'],
    // A proxy adds what it saw at the end, so that part survives whatever the client sent.
    [`${secret}, 192.0.2.1`, '192.0.2.1'],
    [`192.0.2.1, ${secret}`, '-'],
    [secret, '-'],
    ['deadbeef', '-'],
    ['192.0.2.1" 200 "', '-'],
  ].map(([sent, logged]) => ({ sent, logged, path: path() }));
  for (const { sent, path } of cases) {
    const headers = { 'X-Forwarded-For': sent, Authorization: `Basic ${basic}` };
    expect(await raw(`GET ${path} HTTP/1.1`, headers)).toBe(404);
  }
  const { log, forwarded } = await seen(request);
  for (const { sent, logged, path } of cases) {
    const line = log.split('\n').find((entry) => entry.includes(path))!;
    expect.soft(line).toMatch(/^127\.0\.0\.1 - - \[/);
    expect.soft(/" "([^"]*)" 404 [\d.]+ [\d.]+$/.exec(line)?.[1], sent).toBe(logged);
    const call = forwarded.find(({ url }) => url === path)!;
    expect(call.headers['x-forwarded-for']).toBe(`${sent}, 127.0.0.1`);
  }
  expect(log).not.toContain(secret);
});

test('the access log takes only valid IP addresses from X-Forwarded-For', async ({ request }) => {
  const valid = [
    ...['0.0.0.0', '192.0.2.1', '198.51.100.249', '255.255.255.255'],
    ...['2001:db8:0:1:2:3:4:5', '2001:DB8::1', '2001:db8::', '::1', '::', '1:2:3:4:5:6:7::'],
    ...['::2:3:4:5:6:7:8', '1:2:3::5:6:7:8', '::ffff:192.0.2.7', '::192.0.2.7'],
    ...['64:ff9b::192.0.2.7', '1:2:3:4:5:6:192.0.2.7', '1:2:3:4:5::192.0.2.7'],
  ];
  const invalid = [
    // Numbers out of range, and IPv4 that is too short, too long or has a leading zero.
    ...['999.999.999.999', '256.0.2.1', '192.0.2.256', '192.0.2.1000', '192.0.2.01'],
    ...['192.0.2', '192.0.2.', '192.0.2.1.1', '192.0.2.1.'],
    // Too few or too many groups, a long group, and more than one "::".
    ...['dead:beef', 'dead:', ':beef', 'a:b', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9'],
    ...['1:2:3:4::5:6:7:8', '1:2:3:4:5:6:7:8::', '2001:db8::12345', '1::2::3', '2001:db8::g'],
    // Colons only. "::" is a valid address and is above.
    ...[':', ':::', '::::', ':::::::', ':::1', '1:::', ':1::2', '1::2:'],
    // IPv4 inside IPv6 at a wrong place, out of range or with too many groups.
    ...['::ffff:192.0.2.256', '::192.0.2.7:1', '192.0.2.7::', '::ffff:192.0.2', 'ffff:192.0.2.7'],
    ...['1:2:3:4:5:6:7:192.0.2.7', '1:2:3:4:5:6::192.0.2.7'],
    // Ports, brackets, zones and prefixes.
    ...['192.0.2.1:443', '[2001:db8::1]', '[2001:db8::1]:443', 'fe80::1%eth0', '192.0.2.0/24'],
    // Quotes, control characters and other text.
    ...['192.0.2.1"', '"192.0.2.1"', '192.0.2.1\t', '\x01192.0.2.1', '192.0.2.1\x7f', '::1\x1b[0m'],
    ...['192.0.2.1 198.51.100.2', '192.0.2.1;', 'unknown', '-'],
  ];
  const cases = [
    ...valid.flatMap((address) => [
      [address, address],
      [`192.0.2.9, ${address},2001:db8::9`, `192.0.2.9, ${address},2001:db8::9`],
    ]),
    // An invalid entry is dropped with everything before it. What follows it stays.
    ...invalid.flatMap((text) => [
      [`192.0.2.9, ${text}, 198.51.100.2`, '198.51.100.2'],
      [`${text}, 198.51.100.2,2001:db8::9`, '198.51.100.2,2001:db8::9'],
      [`192.0.2.9, ${text}, x`, '-'],
      [`192.0.2.9, ${text}`, '-'],
    ]),
    ['malicious"xx, 999.999.999.999, dead:beef', '-'],
    ['malicious"xx, 999.999.999.999, dead:beef, 192.0.2.1', '192.0.2.1'],
    ['192.0.2.1,', '-'],
    ['192.0.2.1,,198.51.100.2', '198.51.100.2'],
  ].map(([sent, logged]) => {
    // The stub refuses control characters, so nginx answers those requests by itself.
    const toBff = !/[^ -~]/.test(sent);
    const path = `${toBff ? '/api/v1/contents' : '/assets'}/${randomUUID()}`;
    return { sent, logged, toBff, path };
  });
  for (const { sent, path } of cases) {
    expect(await raw(`GET ${path} HTTP/1.1`, { 'X-Forwarded-For': sent }), sent).toBe(404);
  }
  const { log, forwarded } = await seen(request);
  for (const { sent, logged, toBff, path } of cases) {
    const line = log.split('\n').find((entry) => entry.includes(path))!;
    expect.soft(/" "([^"]*)" (?:404|-) [\d.]+ (?:[\d.]+|-)$/.exec(line)?.[1], sent).toBe(logged);
    if (!toBff) continue;
    const call = forwarded.find(({ url }) => url === path)!;
    expect.soft(call.headers['x-forwarded-for']).toBe(`${sent}, 127.0.0.1`);
  }
});

test('a very long X-Forwarded-For is checked quickly', async ({ request }) => {
  const fill = (text: string) => text.repeat(Math.floor(8_000 / text.length));
  const cases = [
    // The repeated part, the end, and whether every address is kept.
    ...['::,', '1.1.1.1,', '1:2:3:4:5:6:7:8, ', '::ffff:192.0.2.7, '].flatMap((text) => [
      { text, end: '::1', kept: true },
      { text, end: 'x', kept: false },
    ]),
    ...['1', ':', '1:', '1.', '::1', ',', ', ', 'x,', '999.999.999.999,', 'dead:beef, '].map(
      (text) => ({ text, end: 'x', kept: false }),
    ),
  ].map((entry) => ({ ...entry, path: `/assets/${randomUUID()}` }));
  for (const { text, end, path } of cases) {
    // nginx joins repeated headers, and takes at most four buffers of 8k: three of these fit.
    const headers = {
      'X-Forwarded-For': fill(text) + '::1',
      'x-forwarded-for': fill(text) + '::1',
      'X-FORWARDED-FOR': fill(text) + end,
    };
    const start = performance.now();
    // The log entry is written before nginx closes the connection.
    expect(await raw(`GET ${path} HTTP/1.1`, headers), text).toBe(404);
    expect.soft(performance.now() - start, `${text} ${end}`).toBeLessThan(250);
  }
  const { log } = await seen(request);
  for (const { text, end, kept, path } of cases) {
    const line = log.split('\n').find((entry) => entry.includes(path))!;
    const part = fill(text) + '::1';
    const logged = /" "([^"]*)" - [\d.]+ -$/.exec(line)?.[1];
    expect.soft(logged, `${text} ${end}`).toBe(kept ? [part, part, part].join(', ') : '-');
  }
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
