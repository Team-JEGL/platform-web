import { describe, expect, it, vi } from 'vitest';
import { ApiClient, INVALID_RESPONSE, NETWORK_ERROR, SESSION_CHANGED } from './client';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });
const problem = (status: number, code: string, headers?: Record<string, string>) =>
  json(status, { code, status, traceId: 'a'.repeat(32) }, headers);
const session = (csrfToken: string, userId: string | null = 'user-1') =>
  json(200, {
    authenticated: userId !== null,
    csrfToken,
    user: userId && { userId, roles: [], mfaAuthenticated: false },
    sessionExpiresAt: null,
  });

function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    if (next instanceof Error) throw next;
    return next;
  });
  const sleep = vi.fn(async () => undefined);
  const header = (call: number, name: string) =>
    (fetch.mock.calls[call][1]?.headers as Record<string, string>)[name];
  return { client: new ApiClient({ fetch, sleep }), fetch, sleep, header };
}

describe('reads', () => {
  it('waits for Retry-After and retries a 503', async () => {
    const { client, sleep } = setup(
      problem(503, 'DEPENDENCY_UNAVAILABLE', { 'Retry-After': '1' }),
      json(200, { ok: true }),
    );
    expect((await client.get('/api/v1/contents')).data).toEqual({ ok: true });
    expect(sleep).toHaveBeenCalledWith(1_000, undefined);
  });

  it('gives up after three attempts and keeps the problem code', async () => {
    const busy = () => problem(503, 'DEPENDENCY_UNAVAILABLE');
    const { client, fetch } = setup(busy(), busy(), busy());
    await expect(client.get('/x')).rejects.toMatchObject({ code: 'DEPENDENCY_UNAVAILABLE' });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('runs in parallel', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetch = vi.fn(async () => {
      await gate;
      return json(200, {});
    });
    const client = new ApiClient({ fetch, sleep: async () => {} });
    const both = Promise.all([client.get('/a'), client.get('/b')]);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    release();
    await both;
  });

  it('rejects an HTML page served for an API path', async () => {
    const { client } = setup(new Response('<!doctype html>', { status: 200 }));
    await expect(client.get('/x')).rejects.toMatchObject({ code: INVALID_RESPONSE });
  });

  it('strips the weak prefix a proxy adds to an ETag', async () => {
    const { client } = setup(json(200, {}, { ETag: 'W/"user-1"' }));
    expect((await client.get('/x')).etag).toBe('"user-1"');
  });

  it('reports a 401 to listeners', async () => {
    const { client } = setup(problem(401, 'BFF_SESSION_REQUIRED'));
    const listener = vi.fn();
    client.onUnauthorized(listener);
    await expect(client.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(listener).toHaveBeenCalledOnce();
  });
});

describe('writes', () => {
  it('fetches the session first and sends its CSRF token', async () => {
    const { client, fetch, header } = setup(session('token-1', null), json(202, {}));
    await client.write('/x', { method: 'POST', body: { a: 1 }, idempotencyKey: 'key' });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/v1/session', '/x']);
    expect(header(1, 'X-CSRF-Token')).toBe('token-1');
    expect(header(1, 'Idempotency-Key')).toBe('key');
    expect(fetch.mock.calls[1][1]).toMatchObject({ credentials: 'same-origin' });
  });

  it('runs one at a time, also after a failure', async () => {
    const order: string[] = [];
    const fetch = vi.fn<typeof globalThis.fetch>(async (path) => {
      if (path === '/api/v1/session') return session('t');
      order.push(`start ${path}`);
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push(`end ${path}`);
      return path === '/1' ? problem(500, 'INTERNAL_ERROR') : json(200, {});
    });
    const client = new ApiClient({ fetch, sleep: async () => {} });
    await Promise.allSettled([
      client.write('/1', { method: 'POST' }),
      client.write('/2', { method: 'POST' }),
    ]);
    expect(order).toEqual(['start /1', 'end /1', 'start /2', 'end /2']);
  });

  it('never resends after a 503 or a lost response', async () => {
    const { client, fetch } = setup(
      session('t'),
      problem(503, 'DEPENDENCY_UNAVAILABLE'),
      new TypeError('connection reset'),
    );
    await expect(client.write('/x', { method: 'POST' })).rejects.toMatchObject({ status: 503 });
    await expect(client.write('/x', { method: 'POST' })).rejects.toMatchObject({
      code: NETWORK_ERROR,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('renews a stale CSRF token once for the same user', async () => {
    const { client, header } = setup(
      session('old'),
      problem(403, 'BFF_CSRF_INVALID'),
      session('new'),
      json(200, { saved: true }),
    );
    expect((await client.write('/x', { method: 'PATCH', body: {} })).data).toEqual({ saved: true });
    expect(header(3, 'X-CSRF-Token')).toBe('new');
  });

  it('does not resend as a different user', async () => {
    const { client, fetch } = setup(
      session('old', 'user-1'),
      problem(403, 'BFF_CSRF_INVALID'),
      session('new', 'user-2'),
    );
    const listener = vi.fn();
    client.onSession(listener);
    await expect(client.write('/x', { method: 'PATCH', body: {} })).rejects.toMatchObject({
      code: SESSION_CHANGED,
    });
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenCalledOnce();
  });
});
