const MAX_RETURN_TO = 512;
const URI_CHARACTERS = /^\/(?!\/)[A-Za-z0-9\-._~%!$&'()*+,;=:@/?]*$/;
/**
 * Pages that make no sense after a login. The verification page also receives a one-time token in
 * its URL, which must never reach `returnTo`: that value ends up in proxy and web-bff logs.
 */
const NO_RETURN = /^\/(?:login|verify(?:-email)?)(?:\/|$)/i;

/** Login is a full-page navigation: web-bff redirects to the issuer and back to `returnTo`. */
export function loginUrl(returnTo: string): string {
  return `/api/v1/auth/login?${new URLSearchParams({ returnTo: safeReturnTo(returnTo) })}`;
}

/** web-bff answers 400 for a `returnTo` it cannot parse, so anything doubtful goes home instead. */
export function safeReturnTo(value: string): string {
  if (value.length > MAX_RETURN_TO || !URI_CHARACTERS.test(value)) return '/';
  if (/%(?![0-9A-Fa-f]{2})/.test(value)) return '/';
  return NO_RETURN.test(decodeBytes(value.split('?', 1)[0])) ? '/' : value;
}

/** The router matches decoded paths. Unlike decodeURIComponent, this accepts any byte. */
function decodeBytes(path: string): string {
  return path.replace(/%(..)/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}
