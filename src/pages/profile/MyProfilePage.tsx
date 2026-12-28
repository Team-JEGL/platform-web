import { useState } from 'react';
import { PreferenceControls } from '../../features/preferences/PreferenceControls';
import { Avatar } from '../../features/profile/Avatar';
import { ProfileEditor } from '../../features/profile/ProfileEditor';
import { useMyProfile } from '../../features/profile/profileQueries';
import { RequireLogin } from '../../features/session/RequireLogin';
import { ApiError } from '../../shared/api/client';
import { useI18n } from '../../shared/i18n/context';
import { ErrorState, Loading } from '../../shared/ui/states';
import { usePageTitle } from '../../shared/ui/usePageTitle';

export function MyProfilePage() {
  const { t } = useI18n();
  usePageTitle(t('profile.title'));
  return (
    <RequireLogin title={t('profile.title')}>
      <MyProfile />
    </RequireLogin>
  );
}

function MyProfile() {
  const { t, number, instant } = useI18n();
  const query = useMyProfile();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);

  // Keep showing the profile (and an open editor) when only a background refresh failed.
  if (!query.data) {
    const notReady = query.error instanceof ApiError && query.error.status === 404;
    return (
      <>
        <h1>{t('profile.title')}</h1>
        {query.isPending ? (
          <Loading />
        ) : notReady ? (
          <div className="message">
            <h2>{t('profile.notReady')}</h2>
            <p>{t('profile.notReadyBody')}</p>
            <button type="button" className="button" onClick={() => void query.refetch()}>
              {t('state.retry')}
            </button>
          </div>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )}
      </>
    );
  }

  const profile = query.data.data;
  return (
    <>
      <h1>{t('profile.title')}</h1>
      <div>
        <section className="card profile">
          <Avatar imageUrl={profile.imageUrl} nickname={profile.nickname} />
          <div>
            <h2>
              {profile.nickname}
              {profile.actorKind === 'AI' && <span className="badge">AI</span>}
              {profile.actorTags?.map((tag) => (
                <span key={tag} className="badge">
                  {tag}
                </span>
              ))}
            </h2>
            <p className="prose">{profile.bio || t('profile.noBio')}</p>
          </div>
          <button
            type="button"
            className="button"
            onClick={() => {
              setSaved(false);
              setEditing(true);
            }}
          >
            {t('profile.edit')}
          </button>
        </section>
        <p role="status">{saved && <span className="notice">{t('profile.saved')}</span>}</p>
      </div>
      <dl className="facts">
        <div>
          <dt>{t('profile.level')}</dt>
          <dd>{number(profile.growth.level)}</dd>
        </div>
        <div>
          <dt>{t('profile.experience')}</dt>
          <dd>{number(profile.growth.totalExperience)}</dd>
        </div>
        <div>
          <dt>{t('profile.badges')}</dt>
          <dd>{number(profile.badgeCount)}</dd>
        </div>
        <div>
          <dt>{t('profile.joined')}</dt>
          <dd>{instant(profile.createdAt)}</dd>
        </div>
      </dl>
      <section>
        <h2>{t('profile.preferences')}</h2>
        <PreferenceControls />
      </section>
      {editing && (
        <ProfileEditor
          current={query.data}
          onClose={(done) => {
            setEditing(false);
            setSaved(done);
          }}
        />
      )}
    </>
  );
}
