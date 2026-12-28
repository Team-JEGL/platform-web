import { matchRoutes } from 'react-router';

/** The email link opens one of these. */
export const VERIFY_PATHS = ['/verify', '/verify-email'];

/** `token` from the email link, `code` and `state` from a login callback. */
const SECRET = /(?:^|[?&#;/\s])(?:[\w.-]*token|code|state)\s*(?:\[[^\]]*\])?\s*=/i;
/** What people type or pick on the explore page. It may read like anything, even "code=404". */
const FREE_TEXT = ['query', 'tag', 'categoryKey', 'sort'];
/** Parameters whose value is an address with parameters of its own. */
const ADDRESSES = ['returnTo', 'next'];

/** The router matches decoded paths. Unlike decodeURIComponent, this accepts any byte. */
export function decodeBytes(text: string): string {
  return text.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}

/** Looks through every layer of encoding. */
function hasSecret(text: string): boolean {
  for (let current = text.replaceAll('+', ' '); ;) {
    if (SECRET.test(current)) return true;
    const decoded = decodeBytes(current);
    if (decoded === current) return false;
    current = decoded;
  }
}

const splitUrl = (url: string) => /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(url)!.slice(1);

/** Goes by the name of a query parameter. Its value counts only where it is an address. */
function isSecretParameter(parameter: string): boolean {
  const [name] = parameter.split('=', 1);
  if (hasSecret(`${name}=`)) return true;
  const plainName = decodeBytes(name);
  if (FREE_TEXT.includes(plainName)) return false;
  if (ADDRESSES.includes(plainName)) {
    const [path, query = '', hash = ''] = splitUrl(
      decodeBytes(parameter.slice(name.length + 1).replaceAll('+', ' ')),
    );
    return hasSecret(path + hash) || query.split('&').some(isSecretParameter);
  }
  // Some servers also separate parameters with ";".
  return parameter.split(';').some((part) => hasSecret(`${part.split('=', 1)[0]}=`));
}

/**
 * Drops secret parameters from a path with an optional query and hash, whatever the path is. Other
 * query parameters stay as they were, whatever their value looks like. The app has no fragment but
 * the skip link's, so any other one goes.
 */
export function withoutSecrets(url: string): string {
  const [path, query = '', hash] = splitUrl(url);
  const kept = query.split('&').filter((parameter) => !isSecretParameter(parameter));
  return (
    (hasSecret(path) ? path.replace(/[^\w/.~-].*$/s, '') : path) +
    (kept.join('&') && `?${kept.join('&')}`) +
    (hash === '#main' ? hash : '')
  );
}

let emailToken = '';

/** The token this page was opened with, until `forgetEmailToken`. */
export const peekEmailToken = () => emailToken;
export const forgetEmailToken = () => {
  emailToken = '';
};

function cleanAddress() {
  const { origin, pathname, search, hash } = window.location;
  const clean = withoutSecrets(pathname + search + hash);
  // The origin matters: "//verify" alone would name another host.
  if (clean !== pathname + search + hash) {
    window.history.replaceState(window.history.state, '', origin + clean);
  }
}

/**
 * Call once, before the router reads the address. Secrets leave the address and its history entry
 * on every path; only a page that the router shows as the verification page gets the token, through
 * memory. A fragment typed later does not reload the page, so `popstate` is covered too: this
 * listener runs before the router's.
 */
export function guardAddress() {
  const { pathname, search } = window.location;
  if (
    matchRoutes(
      VERIFY_PATHS.map((path) => ({ path })),
      pathname,
    )
  ) {
    emailToken = new URLSearchParams(search).get('token') ?? '';
  }
  cleanAddress();
  window.addEventListener('popstate', cleanAddress);
}
