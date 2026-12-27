/** Test-only data. Nothing under src/ imports it, so it never reaches the build. */
export const userId = '01a22161-fe80-7000-8000-00000000a001';
export const contentId = '01a22161-fe80-7000-8000-00000000c001';
const childId = '01a22161-fe80-7000-8000-00000000c002';

export const pageOf = <T>(items: T[], size = 20) => ({
  items,
  page: {
    number: 0,
    size,
    totalElements: items.length,
    totalPages: Math.ceil(items.length / size),
  },
});

export const categories = pageOf([
  { key: 'movie', parentKey: null, names: { ko: '영화', en: 'Movies' }, active: true },
  { key: 'music', parentKey: null, names: { ko: '음악', en: 'Music' }, active: true },
]);

const base = {
  contentId,
  categoryKey: 'movie',
  title: '테스트 작품',
  originalTitle: 'Test Title',
  description: '테스트에서만 쓰는 설명입니다.\n두 번째 줄입니다.',
  parentId: null,
  tags: ['우주', '모험'],
  externalIds: [],
  releaseDate: '2026-01-31',
  attributes: { runtimeMinutes: 124 },
  visibility: 'PUBLIC',
  reviewStatus: 'APPROVED',
  registeredBy: { type: 'SYSTEM', id: '01a22161-fe80-7000-8000-00000000b001' },
  version: 1,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};
export const content = base;
export const child = { ...base, contentId: childId, title: '이어지는 작품', parentId: contentId };

export const reviews = pageOf([
  {
    reviewId: '01a22161-fe80-7000-8000-00000000d001',
    contentId,
    author: { type: 'USER', id: '01a22161-fe80-7000-8000-00000000a002' },
    body: '테스트 후기입니다.',
    visibility: 'PUBLIC',
    version: 1,
    createdAt: '2026-12-02T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
  },
]);

export const profile = {
  userId,
  nickname: '테스트사용자',
  bio: '테스트 소개',
  preferences: { locale: 'ko-KR', timeZone: 'Asia/Seoul' },
  growth: { level: 3, totalExperience: 1250 },
  createdAt: '2026-11-28T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  badgeCount: 2,
  imageUrl: null,
};
