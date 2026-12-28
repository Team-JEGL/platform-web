import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError } from '../../shared/api/client';
import { isNotConnected, register, uuidV7, verifyEmail } from './accountApi';

function clientAnswering(response: Response) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (path) =>
    path === '/api/v1/session'
      ? Response.json({ authenticated: false, csrfToken: 't', user: null })
      : response,
  );
  return { client: new ApiClient({ fetch, sleep: async () => {} }), fetch };
}
const input = { email: 'a@example.com', password: 'secret value', locale: 'ko-KR' };

describe('register', () => {
  it('sends the contract body and key', async () => {
    const { client, fetch } = clientAnswering(
      Response.json({ status: 'VERIFICATION_PENDING' }, { status: 202 }),
    );
    await register(input, 'key-1', client);
    const [path, init] = fetch.mock.calls[1];
    expect(path).toBe('/api/v1/registrations');
    expect(JSON.parse(String(init?.body))).toEqual(input);
    expect(init?.headers).toMatchObject({ 'Idempotency-Key': 'key-1', 'X-CSRF-Token': 't' });
  });

  it.each([
    ['another success status', Response.json({ status: 'VERIFICATION_PENDING' }, { status: 200 })],
    ['another body', Response.json({}, { status: 202 })],
    ['an unrouted path', Response.json({ code: 'BFF_SESSION_REQUIRED' }, { status: 401 })],
    ['the web page', new Response('<html></html>', { status: 200 })],
  ])('does not treat %s as accepted', async (_, response) => {
    const error = await register(input, 'k', clientAnswering(response).client).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(isNotConnected(error)).toBe(true);
  });
});

it('accepts only 204 as a verified email', async () => {
  await verifyEmail('t'.repeat(43), clientAnswering(new Response(null, { status: 204 })).client);
  await expect(
    verifyEmail('t'.repeat(43), clientAnswering(Response.json({})).client),
  ).rejects.toBeInstanceOf(ApiError);
});

it('does not mistake an outage for a missing route', () => {
  expect(isNotConnected(new ApiError(503, 'DEPENDENCY_UNAVAILABLE'))).toBe(false);
  expect(isNotConnected(new ApiError(400, 'VALIDATION_FAILED'))).toBe(false);
});

it('creates a lowercase UUID v7 carrying the time', () => {
  const id = uuidV7(0x0123456789ab);
  expect(id).toMatch(/^01234567-89ab-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
