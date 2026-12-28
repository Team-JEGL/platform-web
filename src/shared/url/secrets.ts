import { matchRoutes } from 'react-router';

/** The email link opens one of these. */
export const VERIFY_PATHS = ['/verify', '/verify-email'];

/** `token` from the email link, `code` and `state` from a login callback. */
const SECRET = /(?:^|[?&#;/\s])(?:[\w.-]*token|code|state)\s*(?:\[[^\]]*\])?\s*=/i;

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

/**
 * Drops secret parameters from a path with an optional query and hash, whatever the path is. Other
 * query parameters stay as they were. The app has no fragment but the skip link's, so any other
 * one goes.
 */
export function withoutSecrets(url: string): string {
  const [, path, query = '', hash] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/s.exec(url)!;
  const kept = query.split('&').filter((parameter) => !hasSecret(parameter));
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
