import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { SearchForm } from '../features/content/SearchForm';
import { PreferenceControls } from '../features/preferences/PreferenceControls';
import { Avatar } from '../features/profile/Avatar';
import { useMyProfile } from '../features/profile/profileQueries';
import { useLogout, useSession } from '../features/session/useSession';
import { useI18n } from '../shared/i18n/context';
import { LoginLink } from '../shared/ui/states';

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const { userId, data: session } = useSession();
  const main = useRef<HTMLElement>(null);
  const firstPath = useRef(pathname);

  // A route change keeps focus on the clicked link, so move it to the new page.
  useEffect(() => {
    if (firstPath.current === pathname) return;
    firstPath.current = '';
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  const links = [
    { to: '/', label: t('nav.home') },
    ...(userId
      ? [
          { to: '/explore', label: t('nav.explore') },
          { to: '/me', label: t('nav.profile') },
        ]
      : []),
  ];

  return (
    <>
      <a className="skip-link" href="#main">
        {t('nav.skip')}
      </a>
      <header className="header">
        <div className="header-inner">
          <Link className="brand" to="/">
            {t('brand.name')}
          </Link>
          {userId && (
            <nav className="main-nav" aria-label={t('nav.main')}>
              {links.map(({ to, label }) => (
                <NavLink key={to} to={to} end={to === '/'}>
                  {label}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="header-end">
            {userId && pathname !== '/' && pathname !== '/explore' && (
              <div className="header-search">
                <SearchForm />
              </div>
            )}
            {session && !userId && (
              <>
                <LoginLink className="button" />
                <Link className="button primary" to="/signup">
                  {t('nav.signup')}
                </Link>
              </>
            )}
            <Menu key={userId ?? 'visitor'} />
          </div>
        </div>
      </header>
      <main id="main" ref={main} tabIndex={-1}>
        {/* A different user gets fresh pages: no open dialog or list carries over. */}
        <Fragment key={userId ?? 'visitor'}>{children}</Fragment>
      </main>
    </>
  );
}

function Menu() {
  const { t } = useI18n();
  const { userId } = useSession();
  const profile = useMyProfile().data?.data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const logout = useLogout(() => navigate('/', { replace: true, state: { loggedOut: true } }));

  if (open && openedAt !== pathname) setOpen(false);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label={t(userId ? 'nav.account' : 'nav.settings')}
        onClick={() => {
          setOpenedAt(pathname);
          setOpen(!open);
        }}
      >
        {userId ? (
          <Avatar imageUrl={profile?.imageUrl ?? null} nickname={profile?.nickname ?? '·'} />
        ) : (
          <span aria-hidden="true">⚙</span>
        )}
      </button>
      <div id="account-menu" className="menu-panel" hidden={!open}>
        {profile && <p className="menu-name">{profile.nickname}</p>}
        {userId && <Link to="/me">{t('nav.profile')}</Link>}
        <PreferenceControls />
        {userId && (
          <button
            type="button"
            className="button"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {t(logout.isPending ? 'nav.loggingOut' : 'nav.logout')}
          </button>
        )}
        {logout.isError && (
          <p className="field-error" role="alert">
            {t('nav.logoutFailed')}
          </p>
        )}
      </div>
    </div>
  );
}
