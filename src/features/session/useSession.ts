import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, LOGOUT_INCOMPLETE, LOGOUT_UNCONFIRMED } from '../../shared/api/client';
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

/**
 * `complete`: web-bff confirmed that auth-service ended its session too.
 * `incomplete`: this site's session is gone, but the auth-service one may still be alive.
 */
export type LogoutOutcome = 'complete' | 'incomplete';

const isIncomplete = (error: unknown) =>
  error instanceof ApiError && error.code === LOGOUT_INCOMPLETE;
const isUserData = (query: { queryKey: readonly unknown[] }) =>
  query.queryKey[0] !== SESSION_KEY[0];

export function useLogout(onDone: (outcome: LogoutOutcome) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<{ outcome: LogoutOutcome; session?: SessionState }> => {
      let failure: unknown;
      try {
        // `redirectTo` is not followed: the app shows its own landing page and notice instead.
        await api.write('/api/v1/auth/logout', { method: 'POST' });
      } catch (error) {
        failure = error;
      }
      let session: SessionState;
      try {
        session = await api.getSession();
      } catch (error) {
        // web-bff drops its own session before it answers this code, so no re-read is needed.
        if (isIncomplete(failure)) return { outcome: 'incomplete' };
        throw error;
      }
      if (session.authenticated) throw failure ?? new ApiError(200, LOGOUT_UNCONFIRMED);
      // An anonymous session says nothing about auth-service; only a successful answer does.
      return { outcome: failure === undefined ? 'complete' : 'incomplete', session };
    },
    onSuccess: ({ outcome, session }) => {
      if (session) client.setQueryData(SESSION_KEY, session);
      else void client.resetQueries({ queryKey: SESSION_KEY });
      client.removeQueries({ predicate: isUserData });
      onDone(outcome);
    },
    onError: (error) => {
      // Someone logged in again meanwhile: drop the old data and load what the new session sees.
      if (isIncomplete(error)) void client.resetQueries({ predicate: isUserData });
      void client.invalidateQueries({ queryKey: SESSION_KEY });
    },
  });
}
