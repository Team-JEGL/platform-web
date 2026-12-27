import { api, ApiError, INVALID_RESPONSE, type ApiClient } from '../../shared/api/client';

/**
 * The only place that knows web-bff's sign-up routes. The paths and body follow the common web-bff
 * contract; web-bff forwards them to auth-service `POST /accounts` and `/email-verifications`.
 */
const REGISTRATIONS = '/api/v1/registrations';
const EMAIL_VERIFICATIONS = '/api/v1/email-verifications';

export interface Registration {
  email: string;
  password: string;
  locale: string;
}

/** `key` identifies one submission: reuse it to resend the same input, never for different input. */
export async function register(input: Registration, key: string, client: ApiClient = api) {
  const result = await client.write<{ status?: string }>(REGISTRATIONS, {
    method: 'POST',
    body: input,
    idempotencyKey: key,
  });
  if (result.status !== 202 || result.data.status !== 'VERIFICATION_PENDING') {
    throw new ApiError(result.status, INVALID_RESPONSE);
  }
}

export async function verifyEmail(token: string, client: ApiClient = api) {
  const result = await client.write(EMAIL_VERIFICATIONS, { method: 'POST', body: { token } });
  if (result.status !== 204) throw new ApiError(result.status, INVALID_RESPONSE);
}

/**
 * True when web-bff or the proxy does not route the call. An unrouted web-bff path is denied with
 * 401 to an anonymous visitor, who needs no session for these two calls.
 */
export function isNotConnected(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ([401, 404, 405, 501].includes(error.status) ||
      error.code === 'BFF_FORBIDDEN' ||
      (error.code === INVALID_RESPONSE && error.status < 500))
  );
}

export function uuidV7(now = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  new DataView(bytes.buffer).setUint16(0, Math.floor(now / 2 ** 32));
  new DataView(bytes.buffer).setUint32(2, now % 2 ** 32);
  bytes[6] = 0x70 | (bytes[6] & 0x0f);
  bytes[8] = 0x80 | (bytes[8] & 0x3f);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
