import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { PreferencesProvider } from '../features/preferences/PreferencesProvider';
import { SESSION_KEY } from '../features/session/useSession';
import { LoginPage } from '../pages/auth/LoginPage';
import { SignupPage } from '../pages/auth/SignupPage';
import { VerifyEmailPage } from '../pages/auth/VerifyEmailPage';
import { ContentPage } from '../pages/content/ContentPage';
import { ExplorePage } from '../pages/content/ExplorePage';
import { HomePage } from '../pages/home/HomePage';
import { MyProfilePage } from '../pages/profile/MyProfilePage';
import { api } from '../shared/api/client';
import { useI18n } from '../shared/i18n/context';
import { VERIFY_PATHS } from '../shared/url/secrets';
import { ErrorBoundary } from '../shared/ui/ErrorBoundary';
import { NotFound } from '../shared/ui/states';
import { usePageTitle } from '../shared/ui/usePageTitle';
import { AppShell } from './AppShell';

function createQueryClient() {
  return new QueryClient({
    // The API client owns retries; see ApiClient.
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  });
}

/** Keeps the cached session in step with what the API and the browser history tell us. */
function useSessionSync(client: QueryClient) {
  useEffect(() => {
    const refetch = () => void client.invalidateQueries({ queryKey: SESSION_KEY });
    // Returning from the login page with "back" can restore this page without reloading it.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) refetch();
    };
    const stopSession = api.onSession((session) => client.setQueryData(SESSION_KEY, session));
    const stopUnauthorized = api.onUnauthorized(refetch);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      stopSession();
      stopUnauthorized();
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [client]);
}

function UnknownPage() {
  const { t } = useI18n();
  usePageTitle(t('state.notFound'));
  return <NotFound title={t('state.notFound')} body={t('state.notFoundBody')} />;
}

export function App() {
  const [client] = useState(createQueryClient);
  useSessionSync(client);
  return (
    <QueryClientProvider client={client}>
      <PreferencesProvider>
        <ErrorBoundary>
          <BrowserRouter>
            <AppShell>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/explore" element={<ExplorePage />} />
                <Route path="/contents/:contentId" element={<ContentPage />} />
                <Route path="/me" element={<MyProfilePage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                {VERIFY_PATHS.map((path) => (
                  <Route key={path} path={path} element={<VerifyEmailPage />} />
                ))}
                <Route path="*" element={<UnknownPage />} />
              </Routes>
            </AppShell>
          </BrowserRouter>
        </ErrorBoundary>
      </PreferencesProvider>
    </QueryClientProvider>
  );
}
