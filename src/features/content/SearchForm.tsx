import { useId, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useI18n } from '../../shared/i18n/context';

/** Always opens the explore page. On that page it keeps the other filters. */
export function SearchForm({ keepFilters = false }: { keepFilters?: boolean }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = useId();
  const current = params.get('query') ?? '';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get('query') ?? '').trim();
    const next = new URLSearchParams(keepFilters ? params : undefined);
    next.delete('page');
    next.delete('query');
    if (query) next.set('query', query);
    navigate({ pathname: '/explore', search: next.toString() });
  }

  return (
    <form className="search" role="search" onSubmit={submit}>
      <label className="visually-hidden" htmlFor={id}>
        {t('search.label')}
      </label>
      <input
        key={current}
        id={id}
        name="query"
        type="search"
        maxLength={100}
        defaultValue={current}
        placeholder={t('search.placeholder')}
      />
      <button type="submit" className="button">
        {t('search.submit')}
      </button>
    </form>
  );
}
