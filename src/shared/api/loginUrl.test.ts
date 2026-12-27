import { expect, it } from 'vitest';
import { loginUrl, safeReturnTo } from './loginUrl';

it('keeps a local path with its query', () => {
  expect(loginUrl('/explore?query=a%20b')).toBe(
    '/api/v1/auth/login?returnTo=%2Fexplore%3Fquery%3Da%2520b',
  );
});

it.each([
  '//evil.example',
  '/\\evil',
  'https://evil.example',
  '/a|b',
  '/%zz',
  '/login?error=x',
  '',
])('replaces %j with the home page', (value) => expect(safeReturnTo(value)).toBe('/'));

it('replaces a path longer than web-bff accepts', () => {
  expect(safeReturnTo(`/${'a'.repeat(512)}`)).toBe('/');
});
