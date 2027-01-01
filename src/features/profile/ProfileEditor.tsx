import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, NETWORK_ERROR, type ApiResult } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errorMessage';
import type { Profile, ProfilePatch } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n/context';
import type { MessageKey } from '../../shared/i18n/messages';
import { useUpdateProfile } from './profileQueries';

const NICKNAME = /^[가-힣A-Za-z0-9_]{2,10}$/;
const BIO_LIMIT = 1000;

function saveError(error: unknown): MessageKey {
  if (error instanceof ApiError) {
    if (error.status === 412) return 'profile.conflict';
    if (error.code === 'USER_NICKNAME_CHANGE_TOO_SOON') return 'profile.tooSoon';
    if (error.code === NETWORK_ERROR || error.status >= 500) return 'profile.uncertain';
  }
  return errorMessage(error);
}

export function ProfileEditor({
  current,
  onClose,
}: {
  current: ApiResult<Profile>;
  onClose: (saved: boolean) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const update = useUpdateProfile();
  // What the user saw when they started, or when they were last told about a conflict.
  const [base, setBase] = useState(current);
  const [nickname, setNickname] = useState(current.data.nickname);
  const [bio, setBio] = useState(current.data.bio ?? '');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const bioLength = Array.from(bio).length;
  // A nickname given before today's rules may stay as it is.
  const nicknameOk = nickname === base.data.nickname || NICKNAME.test(nickname);
  const bioOk = bioLength <= BIO_LIMIT;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!nicknameOk || !bioOk || update.isPending) return;
    const patch: ProfilePatch = {};
    if (nickname !== base.data.nickname) patch.nickname = nickname;
    if (bio !== (base.data.bio ?? '')) patch.bio = bio === '' ? null : bio;
    if (Object.keys(patch).length === 0) return onClose(false);

    // Saving a language or theme also moves the ETag; that is not a conflict for these fields.
    const sameFields =
      current.data.nickname === base.data.nickname && current.data.bio === base.data.bio;
    update.mutate(
      { patch, ifMatch: sameFields ? current.etag : base.etag },
      { onSuccess: () => onClose(true) },
    );
  }

  const conflict = update.error instanceof ApiError && update.error.status === 412;
  // The mutation refetches the profile after a failure; adopt it so the next save is deliberate.
  if (conflict && current.etag !== base.etag) setBase(current);

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        if (!update.isPending) onClose(false);
      }}
    >
      <form onSubmit={submit} noValidate>
        <h2 id={`${id}-title`}>{t('profile.edit')}</h2>
        <label htmlFor={`${id}-nickname`}>{t('profile.nickname')}</label>
        <input
          id={`${id}-nickname`}
          value={nickname}
          autoComplete="off"
          aria-invalid={submitted && !nicknameOk}
          aria-describedby={`${id}-nickname-hint`}
          onChange={(event) => setNickname(event.target.value)}
        />
        <p id={`${id}-nickname-hint`} className={submitted && !nicknameOk ? 'field-error' : 'hint'}>
          {t(submitted && !nicknameOk ? 'profile.nicknameInvalid' : 'profile.nicknameHint')}
        </p>
        <label htmlFor={`${id}-bio`}>{t('profile.bio')}</label>
        <textarea
          id={`${id}-bio`}
          rows={5}
          value={bio}
          aria-invalid={!bioOk}
          aria-describedby={`${id}-bio-hint`}
          onChange={(event) => setBio(event.target.value)}
        />
        <p id={`${id}-bio-hint`} className={bioOk ? 'hint' : 'field-error'}>
          {t('profile.bioCount', { count: bioLength })}
          {!bioOk && ` · ${t('profile.bioInvalid')}`}
        </p>
        {update.isError && (
          <p className="field-error" role="alert">
            {t(saveError(update.error))}
          </p>
        )}
        <div className="actions end">
          <button
            type="button"
            className="button"
            disabled={update.isPending}
            onClick={() => onClose(false)}
          >
            {t('profile.cancel')}
          </button>
          <button type="submit" className="button primary" disabled={update.isPending}>
            {t(update.isPending ? 'profile.saving' : 'profile.save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
