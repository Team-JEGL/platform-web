import { Link, useSearchParams } from 'react-router';
import { useSession } from '../../features/session/useSession';
import { useI18n } from '../../shared/i18n/context';
import { LoginLink } from '../../shared/ui/states';
import { usePageTitle } from '../../shared/ui/usePageTitle';

/** web-bff sends failed logins here as `/login?error=BFF_LOGIN_FAILED`. */
export function LoginPage() {
  const { t } = useI18n();
  usePageTitle(t('login.title'));
  const { userId } = useSession();
  const [params] = useSearchParams();
  if (userId) {
    return (
      <section className="message">
        <h1>{t('login.title')}</h1>
        <p>{t('login.already')}</p>
        <Link className="button" to="/">
          {t('state.goHome')}
        </Link>
      </section>
    );
  }
  return (
    <section className="form-page">
      <h1>{t('login.title')}</h1>
      {params.has('error') && (
        <p className="field-error" role="alert">
          {t('login.failed')}
        </p>
      )}
      <p>{t('login.lead')}</p>
      <div className="actions">
        <LoginLink />
        <Link className="button" to="/signup">
          {t('nav.signup')}
        </Link>
      </div>
    </section>
  );
}
