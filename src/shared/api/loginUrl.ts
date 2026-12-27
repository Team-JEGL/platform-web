const MAX_RETURN_TO = 512;
const URI_CHARACTERS = /^\/(?!\/)[A-Za-z0-9\-._~%!$&'()*+,;=:@/?]*$/;

/** Login is a full-page navigation: web-bff redirects to the issuer and back to `returnTo`. */
export function loginUrl(returnTo: string): string {
  return `/api/v1/auth/login?${new URLSearchParams({ returnTo: safeReturnTo(returnTo) })}`;
}

/** web-bff answers 400 for a `returnTo` it cannot parse, so anything doubtful goes home instead. */
export function safeReturnTo(value: string): string {
  if (value.length > MAX_RETURN_TO || !URI_CHARACTERS.test(value)) return '/';
  if (/%(?![0-9A-Fa-f]{2})/.test(value) || /^\/login(?:[/?]|$)/.test(value)) return '/';
  return value;
}
