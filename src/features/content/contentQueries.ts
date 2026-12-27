import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client';
import type { Category, Content, LikeState, Page, UserReview } from '../../shared/api/types';
import type { Language } from '../../shared/i18n/messages';
import { useSession } from '../session/useSession';

export interface ContentFilter {
  query?: string;
  categoryKey?: string;
  tag?: string;
  sort?: string;
  page?: number;
  size?: number;
}

const UUID7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isContentId = (value: string) => UUID7.test(value);

const CATEGORY_PAGES = 10;

function search(values: object): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined && value !== '') params.set(name, String(value));
  }
  return params.toString();
}

/** Catalog visibility depends on the viewer, so every key starts with the user ID. */
function useRead<T>(key: unknown[], path: string, enabled = true, keepPage = false) {
  const { userId } = useSession();
  return useQuery({
    queryKey: ['user', userId, ...key],
    queryFn: async ({ signal }) => (await api.get<T>(path, signal)).data,
    enabled: enabled && userId !== undefined,
    staleTime: 30_000,
    placeholderData: keepPage ? keepPreviousData : undefined,
  });
}

export const useContents = (filter: ContentFilter) =>
  useRead<Page<Content>>(['contents', filter], `/api/v1/contents?${search(filter)}`, true, true);

export const useContent = (id: string) =>
  useRead<Content>(['content', id], `/api/v1/contents/${id}`, isContentId(id));

export const useChildren = (id: string, page: number, enabled: boolean) =>
  useRead<Page<Content>>(
    ['content', id, 'children', page],
    `/api/v1/contents/${id}/children?${search({ page, size: 12 })}`,
    enabled,
  );

export const useLike = (id: string, enabled: boolean) =>
  useRead<LikeState>(['content', id, 'like'], `/api/v1/contents/${id}/like`, enabled);

export const useReviews = (id: string, page: number, enabled: boolean) =>
  useRead<Page<UserReview>>(
    ['content', id, 'reviews', page],
    `/api/v1/contents/${id}/reviews?${search({ page, size: 10 })}`,
    enabled,
  );

export function useCategories() {
  const { userId } = useSession();
  return useQuery({
    queryKey: ['user', userId, 'categories'],
    queryFn: async ({ signal }) => {
      const items: Category[] = [];
      for (let page = 0; page < CATEGORY_PAGES; page += 1) {
        const path = `/api/v1/categories?${search({ page, size: 100 })}`;
        const { data } = await api.get<Page<Category>>(path, signal);
        items.push(...data.items);
        if (page + 1 >= data.page.totalPages) break;
      }
      return items;
    },
    enabled: userId !== undefined,
    staleTime: 5 * 60_000,
  });
}

export function categoryName(
  categories: Category[] | undefined,
  key: string,
  language: Language,
): string {
  const names = categories?.find((category) => category.key === key)?.names;
  if (!names) return key;
  const inLanguage = (code: string) =>
    Object.entries(names).find(([tag]) => tag.split('-')[0] === code)?.[1];
  return inLanguage(language) ?? inLanguage('ko') ?? Object.values(names)[0] ?? key;
}
