/**
 * One table of ways to write a path that carries a one-time secret, shared by the app tests, the
 * nginx tests and the unit tests. Every rule about secrets must hold for each row.
 */
export interface PathVariant {
  name: string;
  path: string;
  /** What a browser shows when the app is served for this path. */
  page: 'verify' | 'missing';
  /** Where nginx sends it: the app, web-bff, or nowhere (404). */
  goes: 'app' | 'bff' | 'refused';
}

/** Forms that work on any path. `last` marks where the last segment starts. */
function forms(path: string): [name: string, path: string, page: PathVariant['page']][] {
  const last = path.lastIndexOf('/') + 1;
  const [parent, name] = [path.slice(0, last), path.slice(last)];
  const hex = name.charCodeAt(0).toString(16);
  return [
    ['as is', path, 'verify'],
    ['trailing slash', `${path}/`, 'verify'],
    ['upper case', path.toUpperCase(), 'verify'],
    ['mixed case', path.replace(/[a-z]/g, (c, i) => (i % 2 ? c.toUpperCase() : c)), 'verify'],
    ['double slash in front', `/${path}`, 'missing'],
    [
      'double slash before the last segment',
      `${parent === '/' ? '/x/../' : parent}/${name}`,
      'missing',
    ],
    ['double slash at the end', `${path}//`, 'verify'],
    ['encoded slash in front', `/%2F${path.slice(1)}`, 'missing'],
    ['encoded slash at the end', `${path}%2F`, 'missing'],
    ['encoded letter', `${parent}%${hex}${name.slice(1)}`, 'verify'],
    ['double-encoded letter', `${parent}%25${hex}${name.slice(1)}`, 'missing'],
    ['double-encoded slash at the end', `${path}%252F`, 'missing'],
    ['path parameter', `${path};x=1`, 'missing'],
    ['single dot', `/.${path}`, 'verify'],
    ['double dot', `/x/..${path}`, 'verify'],
    ['encoded dots', `/x/%2e%2E${path}`, 'verify'],
    ['trailing dot', `${path}/.`, 'verify'],
    ['unknown path below', `${path}/missing`, 'missing'],
    ['unknown path above', `/missing${path}`, 'missing'],
    ['unknown path next to it', `${path}-missing`, 'missing'],
  ];
}

export const verifyVariants: PathVariant[] = ['/verify', '/verify-email'].flatMap((base) =>
  forms(base).map(([name, path, page]) => ({ name, path, page, goes: 'app' as const })),
);

const elsewhere: Record<string, PathVariant['goes']> = {
  'upper case': 'refused',
  'mixed case': 'refused',
  'unknown path above': 'app',
};
export const callbackVariants: PathVariant[] = forms('/api/v1/auth/callback').map(
  ([name, path]) => ({ name, path, page: 'missing', goes: elsewhere[name] ?? 'bff' }),
);

export const pathVariants = [...verifyVariants, ...callbackVariants];

/** The same synthetic value in every place where a URL can carry one. */
export const secretQuery = (secret: string) => `token=${secret}&code=${secret}&state=${secret}`;
export const secretSuffix = (secret: string) => `?${secretQuery(secret)}#token=${secret}`;
