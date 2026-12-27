import { useMutation } from '@tanstack/react-query';
import { useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { isNotConnected, register, uuidV7 } from '../../features/account/accountApi';
import { useSession } from '../../features/session/useSession';
import { ApiError } from '../../shared/api/client';
import { errorMessage } from '../../shared/api/errorMessage';
import { useI18n } from '../../shared/i18n/context';
import { localeTags, type MessageKey } from '../../shared/i18n/messages';
import { loginUrl } from '../../shared/api/loginUrl';
import { usePageTitle } from '../../shared/ui/usePageTitle';

const EMAIL = /^[^\s@]+@[^\s@]+$/;

function signupError(error: unknown): MessageKey {
  if (isNotConnected(error)) return 'signup.notConnected';
  if (error instanceof ApiError && [400, 422].includes(error.status)) return 'signup.rejected';
  return errorMessage(error);
}

export function SignupPage() {
  const { t, language } = useI18n();
  usePageTitle(t('signup.title'));
  const id = useId();
  const { userId } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  // One key per distinct input, so resending after a lost response cannot register twice.
  const submission = useRef({ input: '', key: '' });

  const signup = useMutation({
    mutationFn: () => {
      const input = { email: email.trim(), password, locale: localeTags[language] };
      const fingerprint = JSON.stringify(input);
      if (submission.current.input !== fingerprint) {
        submission.current = { input: fingerprint, key: uuidV7() };
      }
      return register(input, submission.current.key);
    },
    onSuccess: () => {
      submission.current = { input: '', key: '' };
      setPassword('');
      setConfirm('');
    },
  });

  if (userId) {
    return (
      <section className="message">
        <h1>{t('signup.title')}</h1>
        <p>{t('login.already')}</p>
        <Link className="button" to="/">
          {t('state.goHome')}
        </Link>
      </section>
    );
  }
  if (signup.isSuccess) {
    return (
      <section className="message" role="status">
        <h1>{t('signup.accepted')}</h1>
        <p>{t('signup.acceptedBody', { email: email.trim() })}</p>
        <p className="muted small">{t('signup.acceptedNote')}</p>
        <a className="button" href={loginUrl('/')}>
          {t('nav.login')}
        </a>
      </section>
    );
  }

  const errors: Partial<Record<'email' | 'password' | 'confirm', MessageKey>> = {};
  if (submitted) {
    if (!EMAIL.test(email.trim()) || email.trim().length > 254) {
      errors.email = 'signup.emailInvalid';
    }
    if (!password.trim() || password.length > 128) errors.password = 'signup.passwordInvalid';
    if (confirm !== password) errors.confirm = 'signup.confirmInvalid';
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    const valid =
      EMAIL.test(email.trim()) &&
      email.trim().length <= 254 &&
      password.trim() !== '' &&
      password.length <= 128 &&
      confirm === password;
    if (valid && !signup.isPending) signup.mutate();
  }

  const field = (
    name: 'email' | 'password' | 'confirm',
    type: string,
    autoComplete: string,
    value: string,
    onChange: (value: string) => void,
    hint?: MessageKey,
  ) => (
    <div className="field">
      <label htmlFor={`${id}-${name}`}>{t(`signup.${name}`)}</label>
      <input
        id={`${id}-${name}`}
        type={type}
        autoComplete={autoComplete}
        value={value}
        required
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] || hint ? `${id}-${name}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {(errors[name] ?? hint) && (
        <p id={`${id}-${name}-hint`} className={errors[name] ? 'field-error' : 'hint'}>
          {t((errors[name] ?? hint)!)}
        </p>
      )}
    </div>
  );

  return (
    <section className="form-page">
      <h1>{t('signup.title')}</h1>
      <p>{t('signup.lead')}</p>
      <form onSubmit={submit} noValidate>
        {field('email', 'email', 'email', email, setEmail)}
        {field(
          'password',
          'password',
          'new-password',
          password,
          setPassword,
          'signup.passwordHint',
        )}
        {field('confirm', 'password', 'new-password', confirm, setConfirm)}
        {signup.isError && (
          <p className="field-error" role="alert">
            {t(signupError(signup.error))}
          </p>
        )}
        <button type="submit" className="button primary" disabled={signup.isPending}>
          {t(signup.isPending ? 'signup.submitting' : 'signup.submit')}
        </button>
      </form>
      <p>
        {t('signup.haveAccount')} <a href={loginUrl('/')}>{t('nav.login')}</a>
      </p>
    </section>
  );
}
