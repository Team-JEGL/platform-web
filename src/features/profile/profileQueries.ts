import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type ApiResult } from '../../shared/api/client';
import type { Profile, ProfilePatch } from '../../shared/api/types';
import { useSession } from '../session/useSession';

const PROFILE_PATH = '/api/v1/me/profile';

export const profileKey = (userId: string | undefined) => ['user', userId, 'profile'];

export function useMyProfile() {
  const { userId } = useSession();
  return useQuery({
    queryKey: profileKey(userId),
    queryFn: ({ signal }) => api.get<Profile>(PROFILE_PATH, signal),
    enabled: userId !== undefined,
    staleTime: 60_000,
  });
}

export function useUpdateProfile() {
  const client = useQueryClient();
  const { userId } = useSession();
  return useMutation({
    mutationFn: ({ patch, ifMatch }: { patch: ProfilePatch; ifMatch?: string | null }) =>
      api.write<Profile>(PROFILE_PATH, {
        method: 'PATCH',
        body: patch,
        contentType: 'application/merge-patch+json',
        ifMatch,
      }),
    onSuccess: (result) => client.setQueryData<ApiResult<Profile>>(profileKey(userId), result),
    onError: () => client.invalidateQueries({ queryKey: profileKey(userId) }),
  });
}
