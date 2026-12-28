import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { SESSION_KEY, useLogout } from './useSession';

const member = { authenticated: true, csrfToken: 'csrf', user: { userId: 'u' } };
const visitor = { authenticated: false, csrfToken: 'csrf', user: null };
const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const problem = (status: number, code: string) => answer(status, { code });
const lost = () => Promise.reject(new TypeError('network'));

afterEach(() => vi.unstubAllGlobals());

/** The session is alive until the logout request, and `after` answers every read that follows. */
async function logOut(logout: () => Promise<Response>, after: () => Promise<Response>) {
  let sent = false;
  vi.stubGlobal('fetch', (_: string, init: RequestInit) => {
    if (init.method !== 'POST') return (sent ? after : answer(200, member))();
    sent = true;
    return logout();
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, member);
  client.setQueryData(['profile', 'u'], { nickname: 'n' });
  const onDone = vi.fn();
  const { result } = renderHook(() => useLogout(onDone), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  act(() => result.current.mutate());
  await waitFor(() => expect(result.current.isIdle || result.current.isPending).toBe(false));
  return {
    failed: result.current.isError,
    outcomes: onDone.mock.calls.flat(),
    session: client.getQueryData(SESSION_KEY),
    profile: client.getQueryData(['profile', 'u']),
  };
}

test('a confirmed logout is complete', async () => {
  const result = await logOut(answer(200, { redirectTo: 'x' }), answer(200, visitor));
  expect(result).toEqual({
    failed: false,
    outcomes: ['complete'],
    session: visitor,
    profile: undefined,
  });
});

test.each([
  ['BFF_LOGOUT_INCOMPLETE', problem(503, 'BFF_LOGOUT_INCOMPLETE')],
  ['another outage', problem(503, 'DEPENDENCY_UNAVAILABLE')],
  ['an already ended session', problem(401, 'BFF_SESSION_REQUIRED')],
  ['a lost response', lost],
])('an anonymous session after %s is not a complete logout', async (_, logout) => {
  const result = await logOut(logout, answer(200, visitor));
  expect(result).toEqual({
    failed: false,
    outcomes: ['incomplete'],
    session: visitor,
    profile: undefined,
  });
});

test('BFF_LOGOUT_INCOMPLETE clears the caches even when the session cannot be read', async () => {
  const result = await logOut(problem(503, 'BFF_LOGOUT_INCOMPLETE'), lost);
  expect(result).toEqual({
    failed: false,
    outcomes: ['incomplete'],
    session: undefined,
    profile: undefined,
  });
});

test('BFF_LOGOUT_INCOMPLETE clears the caches even when someone logged in again', async () => {
  const result = await logOut(problem(503, 'BFF_LOGOUT_INCOMPLETE'), answer(200, member));
  expect(result).toMatchObject({ failed: true, outcomes: [], profile: undefined });
});

test.each([
  ['an outage', problem(503, 'DEPENDENCY_UNAVAILABLE'), answer(200, member)],
  ['a success answer', answer(200, { redirectTo: 'x' }), answer(200, member)],
  ['an outage that also blocks the re-read', lost, lost],
])('%s with no proof that the session ended keeps the user', async (_, logout, after) => {
  const result = await logOut(logout, after);
  expect(result).toEqual({
    failed: true,
    outcomes: [],
    session: member,
    profile: { nickname: 'n' },
  });
});
