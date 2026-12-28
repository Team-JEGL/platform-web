import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { isNotConnected, verifyEmail } from '../../features/account/accountApi';
import { useSession } from '../../features/session/useSession';
import { ApiError } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errorMessage';
import { loginUrl } from '../../shared/api/loginUrl';
import { useI18n } from '../../shared/i18n/context';
import type { MessageKey } from '../../shared/i18n/messages';
import { forgetEmailToken, peekEmailToken } from '../../shared/url/secrets';
import { usePageTitle } from '../../shared/ui/usePageTitle';

function verifyError(error: unknown): MessageKey {
  if (isNotConnected(error)) return 'verify.notConnected';
  if (error instanceof ApiError && error.status === 400) return 'verify.invalid';
  return errorMessage(error);
}

/**
 * Opened from the email link. `guardAddress` has already moved the one-time token from the address
 * to memory; a navigation inside the app may still bring one in the router's location. It is sent
 * only when the user presses the button, so link scanners that open the page do not use it up.
 */
export function VerifyEmailPage() {
  const { t } = useI18n();
  usePageTitle(t('verify.title'));
  const { userId } = useSession();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(search).get('token') ?? peekEmailToken());
  const verification = useMutation({ mutationFn: () => verifyEmail(token) });

  // From here on only this page has the token, so opening the page again does not bring it back.
  useEffect(forgetEmailToken, []);

  useEffect(() => {
    // Going through the router matters: history.replaceState would leave the token in useLocation.
    if (search || hash) void navigate({ pathname, search: '', hash: '' }, { replace: true });
  }, [navigate, pathname, search, hash]);

  if (verification.isSuccess) {
    return (
      <section className="message" role="status">
        <h1>{t('verify.done')}</h1>
        <p>{t('verify.doneBody')}</p>
        <a className="button primary" href={loginUrl('/')}>
          {t('nav.login')}
        </a>
      </section>
    );
  }
  const usable = token.length >= 16 && token.length <= 128;
  return (
    <section className="form-page">
      <h1>{t('verify.title')}</h1>
      {userId ? (
        <p role="alert">{t('verify.loggedIn')}</p>
      ) : !usable ? (
        <p role="alert">{t('verify.missing')}</p>
      ) : (
        <>
          <p>{t('verify.lead')}</p>
          {verification.isError && (
            <p className="field-error" role="alert">
              {t(verifyError(verification.error))}
            </p>
          )}
          <div className="actions">
            <button
              type="button"
              className="button primary"
              disabled={verification.isPending}
              onClick={() => verification.mutate()}
            >
              {t(verification.isPending ? 'verify.submitting' : 'verify.submit')}
            </button>
            {verification.isError && (
              <a className="button" href={loginUrl('/')}>
                {t('nav.login')}
              </a>
            )}
          </div>
        </>
      )}
    </section>
  );
}
