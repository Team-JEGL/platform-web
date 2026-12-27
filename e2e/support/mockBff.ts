import type { Page, Request, Route } from '@playwright/test';
import {
  categories,
  child,
  content,
  contentId,
  pageOf,
  profile,
  reviews,
  userId,
} from './fixtures';

type Handler = (route: Route, request: Request) => Promise<void> | void;

export const json = (status: number, body: unknown, headers = {}) => ({
  status,
  headers,
  contentType: status >= 400 ? 'application/problem+json' : 'application/json',
  body: JSON.stringify(body),
});
export const problem = (status: number, code: string, headers = {}) =>
  json(status, { type: 'urn:x', title: 'x', status, code, traceId: 'f'.repeat(32) }, headers);

/** Answers like web-bff at the network edge. `overrides` are keyed by "METHOD /path". */
export async function mockBff(
  page: Page,
  {
    member = false,
    overrides = {},
  }: { member?: boolean; overrides?: Record<string, Handler> } = {},
) {
  const state = { member, profile: structuredClone(profile), revision: 1, calls: [] as string[] };
  const etag = () => `"${userId}-${state.revision}"`;

  await page.route('**/api/v1/**', async (route, request) => {
    const { pathname } = new URL(request.url());
    const call = `${request.method()} ${pathname}`;
    state.calls.push(call);
    if (overrides[call]) return overrides[call](route, request);
    if (request.method() !== 'GET' && request.headers()['x-csrf-token'] !== 'csrf') {
      return route.fulfill(problem(403, 'BFF_CSRF_INVALID'));
    }
    if (call === 'GET /api/v1/session') {
      return route.fulfill(
        json(200, {
          authenticated: state.member,
          csrfToken: 'csrf',
          user: state.member ? { userId, roles: ['USER'], mfaAuthenticated: false } : null,
          sessionExpiresAt: state.member ? '2099-01-01T00:00:00Z' : null,
        }),
      );
    }
    if (!state.member) return route.fulfill(problem(401, 'BFF_SESSION_REQUIRED'));
    switch (call) {
      case 'POST /api/v1/auth/logout':
        state.member = false;
        return route.fulfill(json(200, { redirectTo: 'https://issuer.invalid/logout' }));
      case 'GET /api/v1/me/profile':
        return route.fulfill(json(200, state.profile, { ETag: etag() }));
      case 'PATCH /api/v1/me/profile': {
        const ifMatch = request.headers()['if-match'];
        if (ifMatch && ifMatch !== etag()) {
          return route.fulfill(problem(412, 'PRECONDITION_FAILED'));
        }
        const { preferences, ...fields } = request.postDataJSON();
        Object.assign(state.profile, fields);
        Object.assign(state.profile.preferences, preferences);
        state.revision += 1;
        return route.fulfill(json(200, state.profile, { ETag: etag() }));
      }
      case 'GET /api/v1/categories':
        return route.fulfill(json(200, categories));
      case 'GET /api/v1/contents':
        return route.fulfill(json(200, pageOf([content, child])));
      case `GET /api/v1/contents/${contentId}`:
        return route.fulfill(json(200, content));
      case `GET /api/v1/contents/${contentId}/children`:
        return route.fulfill(json(200, pageOf([child])));
      case `GET /api/v1/contents/${contentId}/like`:
        return route.fulfill(json(200, { contentId, liked: true, likeCount: 7 }));
      case `GET /api/v1/contents/${contentId}/reviews`:
        return route.fulfill(json(200, reviews));
    }
    return route.fulfill(problem(404, 'CONTENT_NOT_FOUND'));
  });
  return state;
}
