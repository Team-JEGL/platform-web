/** Response shapes relayed by web-bff. Only the fields this client reads are declared. */

export interface SessionUser {
  userId: string;
  roles: string[];
  mfaAuthenticated: boolean;
}

export interface SessionState {
  authenticated: boolean;
  csrfToken: string;
  user: SessionUser | null;
  sessionExpiresAt: string | null;
}

export type AppearanceMode = 'LIGHT' | 'DARK' | 'SYSTEM';

export interface Preferences {
  locale: string;
  timeZone: string;
  /** user-service stores it, but web-bff accepts it on PATCH and drops it from responses. */
  appearanceMode?: AppearanceMode;
}

export interface Profile {
  userId: string;
  nickname: string;
  bio: string | null;
  preferences: Preferences;
  growth: { level: number; totalExperience: number };
  createdAt: string;
  updatedAt: string;
  /** web-bff drops both fields today; the tags appear once it relays them. */
  actorKind?: 'HUMAN' | 'AI';
  actorTags?: string[];
  badgeCount: number;
  imageUrl: string | null;
}

export interface ProfilePatch {
  nickname?: string;
  bio?: string | null;
  preferences?: Partial<Preferences>;
}

export interface PageMetadata {
  number: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  page: PageMetadata;
}

export interface Category {
  key: string;
  parentKey: string | null;
  names: Record<string, string>;
  active: boolean;
}

export interface Content {
  contentId: string;
  categoryKey: string;
  title: string;
  originalTitle: string | null;
  description: string | null;
  parentId: string | null;
  tags: string[];
  releaseDate: string | null;
  attributes: Record<string, string | number | boolean>;
  visibility: 'PUBLIC' | 'PRIVATE';
  reviewStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface LikeState {
  contentId: string;
  liked: boolean;
  likeCount: number;
}

export interface UserReview {
  reviewId: string;
  author: { type: string; id: string };
  body: string;
  visibility: 'PUBLIC' | 'FOLLOWERS' | 'PRIVATE';
  createdAt: string;
}
