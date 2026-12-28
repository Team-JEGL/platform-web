import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useI18n } from '../../shared/i18n/context';
import { ErrorState, Loading, LoginLink } from '../../shared/ui/states';
import { useSession } from './useSession';

/** Renders children only for a logged-in user, so nothing inside calls a protected API early. */
export function RequireLogin({ title, children }: { title: string; children: ReactNode }) {
  const { t } = useI18n();
  const session = useSession();
  if (session.userId) return children;
  return (
    <>
      <h1>{title}</h1>
      {session.isPending ? (
        <Loading />
      ) : session.isError ? (
        <ErrorState error={session.error} onRetry={() => void session.refetch()} />
      ) : (
        <div className="message">
          <h2>{t('login.required')}</h2>
          <p>{t('login.requiredBody')}</p>
          <div className="actions">
            <LoginLink />
            <Link className="button" to="/signup">
              {t('nav.signup')}
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
