import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ContentList } from '../../features/content/ContentList';
import {
  categoryName,
  isContentId,
  useCategories,
  useChildren,
  useContent,
  useLike,
  useReviews,
} from '../../features/content/contentQueries';
import { RequireLogin } from '../../features/session/RequireLogin';
import { useSession } from '../../features/session/useSession';
import { ApiError } from '../../shared/api/client';
import type { Category, Content } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n/context';
import { messages, type MessageKey } from '../../shared/i18n/messages';
import { ErrorState, Loading, Message, NotFound, Pager } from '../../shared/ui/states';
import { usePageTitle } from '../../shared/ui/usePageTitle';

export function ContentPage() {
  const { t } = useI18n();
  const { contentId = '' } = useParams();
  usePageTitle(t('nav.explore'));
  return (
    <RequireLogin title={t('nav.explore')}>
      <Detail key={contentId} id={contentId} />
    </RequireLogin>
  );
}

function Detail({ id }: { id: string }) {
  const { t } = useI18n();
  const content = useContent(id);
  const categories = useCategories().data;
  usePageTitle(content.data?.title ?? t('nav.explore'));

  const missing = content.error instanceof ApiError && content.error.status === 404;
  if (!isContentId(id) || missing) {
    return <NotFound title={t('content.notFound')} body={t('content.notFoundBody')} />;
  }
  if (content.isPending) return <Loading rows={5} />;
  if (content.isError) {
    return <ErrorState error={content.error} onRetry={() => void content.refetch()} />;
  }
  return (
    <>
      <Link to="/explore">{t('content.back')}</Link>
      <Overview content={content.data} categories={categories} />
      <Children id={id} categories={categories} />
      {content.data.reviewStatus === 'APPROVED' && <Reviews id={id} />}
    </>
  );
}

function Overview({
  content,
  categories,
}: {
  content: Content;
  categories: Category[] | undefined;
}) {
  const { t, language, date, number } = useI18n();
  const like = useLike(content.contentId, content.reviewStatus === 'APPROVED').data;
  const attributes = Object.entries(content.attributes);

  function attributeLabel(key: string) {
    const messageKey = `content.attr.${key}`;
    return messageKey in messages.ko ? t(messageKey as MessageKey) : key;
  }
  function attributeValue(value: string | number | boolean) {
    if (typeof value === 'boolean') return t(value ? 'content.yes' : 'content.no');
    return typeof value === 'number' ? number(value) : value;
  }

  return (
    <article className="detail">
      <header>
        <p className="muted">{categoryName(categories, content.categoryKey, language)}</p>
        <h1>{content.title}</h1>
        {content.originalTitle && content.originalTitle !== content.title && (
          <p className="muted">{content.originalTitle}</p>
        )}
        <p className="badges">
          {content.reviewStatus !== 'APPROVED' && (
            <span className="badge">{t(`content.status.${content.reviewStatus}`)}</span>
          )}
          {content.visibility === 'PRIVATE' && (
            <span className="badge">{t('content.private')}</span>
          )}
          {like && <span>{t('content.likes', { count: number(like.likeCount) })}</span>}
          {like?.liked && <span className="badge">{t('content.liked')}</span>}
        </p>
      </header>
      <p className="prose">{content.description || t('content.noDescription')}</p>
      {content.parentId && (
        <p>
          <Link to={`/contents/${content.parentId}`}>{t('content.parent')}</Link>
        </p>
      )}
      {(content.releaseDate || attributes.length > 0) && (
        <section>
          <h2>{t('content.info')}</h2>
          <dl className="facts">
            {content.releaseDate && (
              <div>
                <dt>{t('content.releaseDate')}</dt>
                <dd>{date(content.releaseDate)}</dd>
              </div>
            )}
            {attributes.map(([key, value]) => (
              <div key={key}>
                <dt>{attributeLabel(key)}</dt>
                <dd>{attributeValue(value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      {content.tags.length > 0 && (
        <section>
          <h2>{t('content.tags')}</h2>
          <ul className="chips">
            {content.tags.map((tag) => (
              <li key={tag}>
                <Link className="chip" to={`/explore?${new URLSearchParams({ tag })}`}>
                  {tag}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function Children({ id, categories }: { id: string; categories: Category[] | undefined }) {
  const { t } = useI18n();
  const [page, setPage] = useState(0);
  const children = useChildren(id, page, true);
  // Most titles have no children, so an empty first page shows nothing at all.
  if (children.data?.page.totalElements === 0) return null;
  if (children.isPending && page === 0) return null;
  return (
    <section>
      <h2>{t('content.children')}</h2>
      {children.isPending ? (
        <Loading />
      ) : children.isError ? (
        <ErrorState error={children.error} onRetry={() => void children.refetch()} />
      ) : (
        <>
          <ContentList items={children.data.items} categories={categories} />
          <Pager page={page} totalPages={children.data.page.totalPages} onChange={setPage} />
        </>
      )}
    </section>
  );
}

function Reviews({ id }: { id: string }) {
  const { t, instant } = useI18n();
  const { userId } = useSession();
  const [page, setPage] = useState(0);
  const reviews = useReviews(id, page, true);
  return (
    <section>
      <h2>{t('content.reviews')}</h2>
      {reviews.isPending ? (
        <Loading />
      ) : reviews.isError ? (
        <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} />
      ) : reviews.data.items.length === 0 ? (
        <Message>
          <p>{t('content.reviewsEmpty')}</p>
        </Message>
      ) : (
        <>
          <ul className="reviews">
            {reviews.data.items.map((review) => (
              <li key={review.reviewId} className="card">
                <p className="muted small">
                  {t(review.author.id === userId ? 'content.reviewMine' : 'content.reviewOther')}
                  {` · ${instant(review.createdAt)}`}
                  {review.visibility === 'PRIVATE' && ` · ${t('content.private')}`}
                  {review.visibility === 'FOLLOWERS' && ` · ${t('content.followersOnly')}`}
                </p>
                <p className="prose">{review.body}</p>
              </li>
            ))}
          </ul>
          <Pager page={page} totalPages={reviews.data.page.totalPages} onChange={setPage} />
        </>
      )}
    </section>
  );
}
