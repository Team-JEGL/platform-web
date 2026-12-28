import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const template = readFileSync('deploy/nginx/platform-web.conf.template', 'utf8');
/** The template's list of API routes that keep a detailed error log. */
const listed = new RegExp(/location ~ (\^\/api\/v1\/\(session\S+\$) \{/.exec(template)![1]);

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .map((name) => ({ name, text: readFileSync(`src/${name}`, 'utf8') }));
const uses = sources.flatMap(({ name, text }) =>
  // An API path in the middle of a string, or put together from parts, would escape this test.
  [...text.matchAll(/(.)(\/api\/v[^'"`?\s]*)/g)].map(([, before, path]) => ({
    name,
    before,
    path,
  })),
);

it('finds the API paths of the app', () => {
  expect(new Set(uses.map(({ path }) => path)).size).toBeGreaterThanOrEqual(12);
});

it.each(uses)('nginx lists $path from $name', ({ before, path }) => {
  expect(before).toMatch(/['"`]/);
  // A path that ends in "/" is a prefix, so something follows it.
  const example = path.replace(/\$\{\w+\}/g, 'some-id').replace(/\/$/, '/some-id/image');
  expect(example).toMatch(listed);
});
