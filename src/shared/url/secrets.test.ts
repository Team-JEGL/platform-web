import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pathVariants, secretSuffix } from '../../../e2e/support/pathVariants';
import { loginUrl } from '../api/loginUrl';
import { forgetEmailToken, guardAddress, peekEmailToken, withoutSecrets } from './secrets';

const secret = 'synthetic-secret-value';
const place = () => window.location.href.slice(window.location.origin.length);
const open = (url: string, state: unknown = null) =>
  window.history.replaceState(state, '', window.location.origin + url);

let stop: AbortController;
beforeEach(() => {
  // guardAddress is called once per page load, so its listener has no way to be removed.
  stop = new AbortController();
  const add = window.addEventListener.bind(window);
  vi.spyOn(window, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) =>
      add(type, listener, { signal: stop.signal }),
  );
});
afterEach(() => {
  stop.abort();
  vi.restoreAllMocks();
  forgetEmailToken();
  open('/');
});

it.each(pathVariants)('$path ($name) leaves no secret behind', ({ path, page }) => {
  expect(loginUrl(path + secretSuffix(secret))).not.toContain(secret);
  open(path + secretSuffix(secret), { idx: 3 });
  guardAddress();
  expect(place()).not.toContain(secret);
  expect(window.history.state).toEqual({ idx: 3 });
  expect(peekEmailToken()).toBe(page === 'verify' ? secret : '');
});

it.each([
  ['/explore?query=a%20b&token=x&page=2', '/explore?query=a%20b&page=2'],
  ['/explore?TOKEN=x', '/explore'],
  ['/explore?%74oken=x', '/explore'],
  ['/explore?%2574oken%253Dx', '/explore'],
  ['/explore?token[]=x&token%5B0%5D=x', '/explore'],
  ['/explore?access_token=x&verification-token=x', '/explore'],
  ['/explore?a=1;token=x', '/explore'],
  ['/explore?next=%2Fverify%3Ftoken%3Dx', '/explore'],
  ['/explore?code=x&state=x', '/explore'],
  ['/explore#/verify?token=x', '/explore'],
  ['/explore#x', '/explore'],
  ['/verify;token=x', '/verify'],
  ['/verify%3Ftoken=x', '/verify'],
  ['/verify%253Ftoken%253Dx', '/verify'],
])('cleans %j', (url, clean) => expect(withoutSecrets(url)).toBe(clean));

it.each([
  '/explore?query=token%20code+state&tag=a%2Fb#main',
  '/explore?query=%ff%zz&barcode=1&estate=2',
  '/contents/a%20b?page=2',
])('keeps %j', (url) => expect(withoutSecrets(url)).toBe(url));

it('drops the token from a return address on an ordinary page', () => {
  expect(loginUrl('/explore?query=a&token=x')).toBe(loginUrl('/explore?query=a'));
});

it('leaves an ordinary address alone', () => {
  open('/explore?query=a');
  const replace = vi.spyOn(window.history, 'replaceState');
  guardAddress();
  expect(replace).not.toHaveBeenCalled();
});
