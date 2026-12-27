import type { SessionState } from './types';

const SESSION_PATH = '/api/v1/session';
const REQUEST_TIMEOUT_MS = 15_000;
const GET_ATTEMPTS = 3;
const MAX_RETRY_DELAY_MS = 5_000;

/** `code` is the Problem `code` from web-bff, or one of the client-side codes below. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly traceId: string | null;

  constructor(status: number, code: string, traceId: string | null = null) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.traceId = traceId;
  }
}

export const NETWORK_ERROR = 'CLIENT_NETWORK_ERROR';
export const INVALID_RESPONSE = 'CLIENT_INVALID_RESPONSE';
/** The cookie now belongs to someone else (or no one), so the pending write was not sent again. */
export const SESSION_CHANGED = 'CLIENT_SESSION_CHANGED';
export const LOGOUT_UNCONFIRMED = 'CLIENT_LOGOUT_UNCONFIRMED';
/** From web-bff: its own session is gone, but auth-service did not confirm ending the login. */
export const LOGOUT_INCOMPLETE = 'BFF_LOGOUT_INCOMPLETE';

export interface ApiResult<T> {
  status: number;
  data: T;
  etag: string | null;
}

interface WriteOptions {
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  contentType?: string;
  ifMatch?: string | null;
  idempotencyKey?: string;
}

interface ClientDependencies {
  fetch: typeof fetch;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const browser: ClientDependencies = {
  fetch: (input, init) => globalThis.fetch(input, init),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(signal.reason);
        },
        { once: true },
      );
    }),
};

/**
 * Same-origin client for web-bff's cookie session.
 *
 * - Reads run in parallel. Only a read that got 503 is retried, a bounded number of times.
 * - Writes run one at a time and are never retried after a 5xx or a lost response, because the
 *   downstream service may already have applied them.
 * - The CSRF token lives in memory only.
 */
export class ApiClient {
  private session: SessionState | null = null;
  private lastWrite: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<(session: SessionState) => void>();
  private readonly unauthorizedListeners = new Set<() => void>();
  private readonly deps: ClientDependencies;

  constructor(deps: ClientDependencies = browser) {
    this.deps = deps;
  }

  /** Called when a write had to re-read the session, so the UI can follow a changed user. */
  onSession(listener: (session: SessionState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  async getSession(signal?: AbortSignal): Promise<SessionState> {
    const { data } = await this.get<SessionState>(SESSION_PATH, signal);
    if (typeof data?.csrfToken !== 'string') throw new ApiError(200, INVALID_RESPONSE);
    this.session = data;
    return data;
  }

  async get<T>(path: string, signal?: AbortSignal): Promise<ApiResult<T>> {
    for (let attempt = 1; ; attempt += 1) {
      const response = await this.send(path, { headers: { Accept: 'application/json' } }, signal);
      if (response.status !== 503 || attempt === GET_ATTEMPTS) return this.read<T>(response);
      await this.deps.sleep(retryDelay(response, attempt), signal);
    }
  }

  write<T>(path: string, options: WriteOptions): Promise<ApiResult<T>> {
    const run = this.lastWrite.then(() => this.writeNow<T>(path, options));
    this.lastWrite = run.catch(() => undefined);
    return run;
  }

  private async writeNow<T>(path: string, options: WriteOptions): Promise<ApiResult<T>> {
    const before = this.session ?? (await this.getSession());
    try {
      return await this.read<T>(await this.sendWrite(path, options, before.csrfToken));
    } catch (error) {
      // web-bff rejects a stale CSRF token before it reaches a handler, so one resend is safe.
      if (!(error instanceof ApiError) || error.code !== 'BFF_CSRF_INVALID') throw error;
    }
    const after = await this.getSession();
    this.listeners.forEach((listener) => listener(after));
    if (after.user?.userId !== before.user?.userId) throw new ApiError(403, SESSION_CHANGED);
    return this.read<T>(await this.sendWrite(path, options, after.csrfToken));
  }

  private sendWrite(path: string, options: WriteOptions, csrfToken: string): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-CSRF-Token': csrfToken,
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = options.contentType ?? 'application/json';
    }
    if (options.ifMatch) headers['If-Match'] = options.ifMatch;
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
    return this.send(path, {
      method: options.method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  }

  private async send(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    try {
      return await this.deps.fetch(path, {
        ...init,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(0, NETWORK_ERROR);
    }
  }

  private async read<T>(response: Response): Promise<ApiResult<T>> {
    if (response.status === 204) return { status: 204, data: undefined as T, etag: null };
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      // A proxy error page, or index.html served for an unrouted API path.
      throw new ApiError(response.status, INVALID_RESPONSE);
    }
    if (response.ok) {
      // A compressing proxy may weaken the tag, but If-Match needs the original strong one.
      const etag = response.headers.get('ETag')?.replace(/^W\//, '') ?? null;
      return { status: response.status, data: body as T, etag };
    }
    const problem = (body ?? {}) as { code?: unknown; traceId?: unknown };
    const code = typeof problem.code === 'string' ? problem.code : INVALID_RESPONSE;
    if (response.status === 401) this.unauthorizedListeners.forEach((listener) => listener());
    throw new ApiError(
      response.status,
      code,
      typeof problem.traceId === 'string' ? problem.traceId : null,
    );
  }
}

function retryDelay(response: Response, attempt: number): number {
  const header = response.headers.get('Retry-After');
  const seconds = header === null ? NaN : Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
  }
  return 300 * 2 ** (attempt - 1) + Math.random() * 200;
}

export const api = new ApiClient();
