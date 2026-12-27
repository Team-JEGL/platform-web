import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, LOGOUT_UNCONFIRMED } from '../../shared/api/client';
import type { SessionState } from '../../shared/api/types';

export const SESSION_KEY = ['session'];

export function useSession() {
  const query = useQuery({
    queryKey: SESSION_KEY,
    queryFn: ({ signal }) => api.getSession(signal),
    staleTime: 30_000,
    // Notices a login, logout or account switch made in another tab.
    refetchOnWindowFocus: true,
    // Pages swap content when this fails; refetching on that mount would loop forever.
    retryOnMount: false,
  });
  return { ...query, userId: query.data?.authenticated ? query.data.user?.userId : undefined };
}

export function useLogout(onDone: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<SessionState> => {
      let failure: unknown = new ApiError(200, LOGOUT_UNCONFIRMED);
      try {
        await api.write('/api/v1/auth/logout', { method: 'POST' });
      } catch (error) {
        failure = error;
      }
      // The session itself decides the outcome: a failed or lost response may still have ended it,
      // and a successful one is not reported as a logout while the session is alive.
      const session = await api.getSession();
      if (session.authenticated) throw failure;
      return session;
    },
    // `redirectTo` is not followed: auth-service rejects it without an id_token_hint, which web-bff
    // deliberately never exposes, so following it would strand the user on an error page.
    onSuccess: (session) => {
      client.setQueryData(SESSION_KEY, session);
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== SESSION_KEY[0] });
      onDone();
    },
    onError: () => client.invalidateQueries({ queryKey: SESSION_KEY }),
  });
}
