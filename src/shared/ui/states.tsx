import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { ApiError } from '../api/client';
import { errorMessage } from '../api/errorMessage';
import { loginUrl } from '../api/loginUrl';
import { useI18n } from '../i18n/context';

export function Loading({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="loading" role="status">
      <span className="visually-hidden">{t('state.loading')}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton" aria-hidden="true" />
      ))}
    </div>
  );
}

export function Message({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="message">
      {title && <h2>{title}</h2>}
      {children}
    </div>
  );
}

export function LoginLink({ className = 'button primary' }: { className?: string }) {
  const { t } = useI18n();
  const { pathname, search } = useLocation();
  return (
    <a className={className} href={loginUrl(pathname + search)}>
      {t('nav.login')}
    </a>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useI18n();
  const traceId = error instanceof ApiError ? error.traceId : null;
  return (
    <div className="message" role="alert">
      <h2>{t('state.error')}</h2>
      <p>{t(errorMessage(error))}</p>
      {traceId && <p className="muted small">{t('state.trace', { id: traceId })}</p>}
      <div className="actions">
        <button type="button" className="button" onClick={onRetry}>
          {t('state.retry')}
        </button>
        {error instanceof ApiError && error.status === 401 && <LoginLink />}
      </div>
    </div>
  );
}

export function NotFound({ title, body }: { title: string; body: string }) {
  const { t } = useI18n();
  return (
    <section className="message">
      <h1>{title}</h1>
      <p>{body}</p>
      <Link className="button" to="/">
        {t('state.goHome')}
      </Link>
    </section>
  );
}

export function Pager({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const { t } = useI18n();
  if (totalPages <= 1) return null;
  return (
    <nav className="pager" aria-label={t('page.nav')}>
      <button
        type="button"
        className="button"
        disabled={page <= 0}
        onClick={() => onChange(page - 1)}
      >
        {t('page.previous')}
      </button>
      <span>{t('page.position', { current: page + 1, total: totalPages })}</span>
      <button
        type="button"
        className="button"
        disabled={page + 1 >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        {t('page.next')}
      </button>
    </nav>
  );
}
