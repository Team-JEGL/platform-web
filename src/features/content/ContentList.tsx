import { Link } from 'react-router';
import type { Category, Content } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n/context';
import { categoryName } from './contentQueries';

export function ContentList({
  items,
  categories,
}: {
  items: Content[];
  categories: Category[] | undefined;
}) {
  const { language, t, date } = useI18n();
  return (
    <ul className="content-list">
      {items.map((content) => (
        <li key={content.contentId} className="card">
          <p className="muted small">
            {categoryName(categories, content.categoryKey, language)}
            {content.releaseDate && ` · ${date(content.releaseDate)}`}
          </p>
          <h3>
            <Link to={`/contents/${content.contentId}`}>{content.title}</Link>
          </h3>
          {content.description && <p className="excerpt">{content.description}</p>}
          {content.reviewStatus !== 'APPROVED' && (
            <span className="badge">{t(`content.status.${content.reviewStatus}`)}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
