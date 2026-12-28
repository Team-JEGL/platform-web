import { useId } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ContentList } from '../../features/content/ContentList';
import { SearchForm } from '../../features/content/SearchForm';
import { categoryName, useCategories, useContents } from '../../features/content/contentQueries';
import { RequireLogin } from '../../features/session/RequireLogin';
import { useI18n } from '../../shared/i18n/context';
import { ErrorState, Loading, Message, Pager } from '../../shared/ui/states';
import { usePageTitle } from '../../shared/ui/usePageTitle';

const SORTS = ['createdAt,desc', 'releaseDate,desc', 'title,asc'] as const;

export function ExplorePage() {
  const { t } = useI18n();
  usePageTitle(t('explore.title'));
  return (
    <RequireLogin title={t('explore.title')}>
      <Explore />
    </RequireLogin>
  );
}

function Explore() {
  const { t, language, number } = useI18n();
  const id = useId();
  const [params, setParams] = useSearchParams();
  const query = params.get('query')?.trim().slice(0, 100) || undefined;
  const categoryKey = params.get('categoryKey') || undefined;
  const tag = params.get('tag') || undefined;
  const sort = SORTS.find((value) => value === params.get('sort'));
  const pageNumber = Number(params.get('page') ?? 1);
  const page = Number.isInteger(pageNumber) && pageNumber > 0 ? pageNumber - 1 : 0;
  const filtered = Boolean(query || categoryKey || tag);

  const categories = useCategories();
  const contents = useContents({ query, categoryKey, tag, sort, page, size: 20 });

  function change(name: string, value: string | undefined) {
    const next = new URLSearchParams(params);
    if (name !== 'page') next.delete('page');
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  }

  // Keep an inactive or unknown category from the URL selectable, so the control shows the truth.
  const options = (categories.data ?? []).filter(
    ({ active, key }) => active || key === categoryKey,
  );
  const missing = categoryKey && !options.some(({ key }) => key === categoryKey);

  return (
    <>
      <h1>{t('explore.title')}</h1>
      <div className="filters">
        <SearchForm keepFilters />
        <div className="field">
          <label htmlFor={`${id}-category`}>{t('explore.category')}</label>
          <select
            id={`${id}-category`}
            value={categoryKey ?? ''}
            onChange={(event) => change('categoryKey', event.target.value)}
          >
            <option value="">{t('explore.allCategories')}</option>
            {missing && <option value={categoryKey}>{categoryKey}</option>}
            {options.map(({ key }) => (
              <option key={key} value={key}>
                {categoryName(categories.data, key, language)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-sort`}>{t('explore.sort')}</label>
          <select
            id={`${id}-sort`}
            value={sort ?? ''}
            onChange={(event) => change('sort', event.target.value)}
          >
            <option value="">{t('explore.sort.default')}</option>
            {SORTS.map((value) => (
              <option key={value} value={value}>
                {t(`explore.sort.${value}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {tag && (
        <button
          type="button"
          className="chip"
          aria-label={t('explore.clearTag', { tag })}
          onClick={() => change('tag', undefined)}
        >
          {t('explore.tag', { tag })} <span aria-hidden="true">×</span>
        </button>
      )}
      {contents.isPending ? (
        <Loading rows={5} />
      ) : contents.isError ? (
        <ErrorState error={contents.error} onRetry={() => void contents.refetch()} />
      ) : (
        <div className="results" aria-busy={contents.isPlaceholderData}>
          <p className="muted" role="status">
            {t('explore.count', { count: number(contents.data.page.totalElements) })}
          </p>
          {contents.data.items.length === 0 ? (
            <Message>
              <p>{t(filtered || page > 0 ? 'explore.empty' : 'explore.emptyAll')}</p>
              {(filtered || page > 0) && (
                <Link className="button" to="/explore">
                  {t('explore.reset')}
                </Link>
              )}
            </Message>
          ) : (
            <>
              <ContentList items={contents.data.items} categories={categories.data} />
              <Pager
                page={page}
                totalPages={contents.data.page.totalPages}
                onChange={(next) => {
                  change('page', String(next + 1));
                  window.scrollTo(0, 0);
                }}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
