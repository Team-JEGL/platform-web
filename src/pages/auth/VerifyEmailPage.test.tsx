import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { BrowserRouter, MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { SESSION_KEY } from '../../features/session/useSession';
import { LoginLink } from '../../shared/ui/states';
import { VerifyEmailPage } from './VerifyEmailPage';

const token = 'synthetic-verification-token';
const paths = ['/verify', '/verify-email', '/verify/', '/VERIFY', '/Verify-Email/'];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

test.each(paths)('a login link on %s has no token even in its first render', (path) => {
  const html = renderToString(
    <MemoryRouter initialEntries={[`${path}?token=${token}#${token}`]}>
      <LoginLink />
    </MemoryRouter>,
  );
  expect(html).toContain('href="/api/v1/auth/login?returnTo=%2F"');
});

function RouterLocation() {
  const { pathname, search, hash } = useLocation();
  return <output>{pathname + search + hash}</output>;
}

test.each(paths)('%s drops the token from the router and still verifies', async (path) => {
  const sent: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (init.method !== 'POST') {
      return Promise.resolve(
        Response.json({ authenticated: false, csrfToken: 'csrf', user: null }),
      );
    }
    sent.push([url, JSON.parse(init.body as string)]);
    return Promise.resolve(
      sent.length === 1
        ? Response.json({ code: 'AUTH_VERIFICATION_TOKEN_INVALID' }, { status: 400 })
        : new Response(null, { status: 204 }),
    );
  });
  window.history.replaceState(null, '', `${path}?token=${token}#${token}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(SESSION_KEY, { authenticated: false, csrfToken: 'csrf', user: null });
  // StrictMode runs every effect and initializer twice.
  render(
    <StrictMode>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <RouterLocation />
          <VerifyEmailPage />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  );

  expect(screen.getByText(path)).toBeInTheDocument();
  expect(window.location.href).toBe(`${window.location.origin}${path}`);
  expect(JSON.stringify(window.history.state)).not.toContain(token);
  expect(sent).toEqual([]);

  fireEvent.click(screen.getByRole('button', { name: '이메일 인증하기' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: '이메일 인증하기' }));
  await screen.findByRole('heading', { name: '이메일을 인증했습니다' });
  const request = ['/api/v1/email-verifications', { token }];
  expect(sent).toEqual([request, request]);
  expect(screen.getByText(path)).toBeInTheDocument();
});
