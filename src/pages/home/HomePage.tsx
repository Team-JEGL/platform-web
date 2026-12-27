import { Link, useLocation } from 'react-router';
import { ContentList } from '../../features/content/ContentList';
import { SearchForm } from '../../features/content/SearchForm';
import { categoryName, useCategories, useContents } from '../../features/content/contentQueries';
import { useMyProfile } from '../../features/profile/profileQueries';
import { useSession, type LogoutOutcome } from '../../features/session/useSession';
import { useI18n } from '../../shared/i18n/context';
import { ErrorState, Loading, LoginLink, Message } from '../../shared/ui/states';
import { usePageTitle } from '../../shared/ui/usePageTitle';

export function HomePage() {
  usePageTitle(undefined);
  const session = useSession();
  if (session.userId) return <MemberHome />;
  if (session.isPending) return <Loading />;
  return <Landing />;
}

function Landing() {
  const { t } = useI18n();
  const session = useSession();
  const logout = (useLocation().state as { logout?: LogoutOutcome } | null)?.logout;
  return (
    <>
      {logout === 'complete' && (
        <p className="notice" role="status">
          {t('home.loggedOut')}
        </p>
      )}
      {logout === 'incomplete' && (
        <p className="notice warning" role="alert">
          {t('home.logoutIncomplete')}
        </p>
      )}
      <section className="hero">
        <h1>{t('home.title')}</h1>
        <p>{t('home.lead')}</p>
        <div className="actions">
          <Link className="button primary" to="/signup">
            {t('nav.signup')}
          </Link>
          <LoginLink className="button" />
        </div>
        <p className="small">{t('home.accountNote')}</p>
      </section>
      {session.isError && (
        <ErrorState error={session.error} onRetry={() => void session.refetch()} />
      )}
      <ul className="features">
        {(['search', 'detail', 'profile'] as const).map((feature) => (
          <li key={feature}>
            <h2>{t(`home.feature.${feature}`)}</h2>
            <p>{t(`home.feature.${feature}.body`)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function MemberHome() {
  const { t, language } = useI18n();
  const profile = useMyProfile().data?.data;
  const latest = useContents({ sort: 'createdAt,desc', size: 6 });
  const categories = useCategories();
  const topLevel = categories.data?.filter(({ active, parentKey }) => active && !parentKey) ?? [];
  return (
    <>
      <section className="hero">
        <h1>{profile ? t('home.welcome', { name: profile.nickname }) : t('home.welcomePlain')}</h1>
        <p>{t('home.welcomeLead')}</p>
        <SearchForm />
      </section>
      {topLevel.length > 0 && (
        <section>
          <h2>{t('home.categories')}</h2>
          <ul className="chips">
            {topLevel.map(({ key }) => (
              <li key={key}>
                <Link className="chip" to={`/explore?categoryKey=${encodeURIComponent(key)}`}>
                  {categoryName(categories.data, key, language)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <div className="section-head">
          <h2>{t('home.latest')}</h2>
          <Link to="/explore">{t('home.more')}</Link>
        </div>
        {latest.isPending ? (
          <Loading />
        ) : latest.isError ? (
          <ErrorState error={latest.error} onRetry={() => void latest.refetch()} />
        ) : latest.data.items.length === 0 ? (
          <Message>
            <p>{t('explore.emptyAll')}</p>
          </Message>
        ) : (
          <ContentList items={latest.data.items} categories={categories.data} />
        )}
      </section>
    </>
  );
}
