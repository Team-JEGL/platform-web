import type { MessageKey } from '../i18n/messages';
import { ApiError, NETWORK_ERROR, SESSION_CHANGED } from './client';

export function errorMessage(error: unknown): MessageKey {
  if (!(error instanceof ApiError)) return 'error.unknown';
  if (error.code === NETWORK_ERROR) return 'error.network';
  if (error.code === SESSION_CHANGED) return 'error.sessionChanged';
  if (error.status === 401) return 'error.session';
  if (error.status === 429) return 'error.limited';
  if (error.status === 403) return 'error.forbidden';
  if (error.status === 400) return 'error.validation';
  if (error.status >= 500) return 'error.unavailable';
  return 'error.unknown';
}
