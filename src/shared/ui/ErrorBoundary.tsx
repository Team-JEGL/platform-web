import { Component, type ReactNode } from 'react';
import { useI18n } from '../i18n/context';

function Crash() {
  const { t } = useI18n();
  return (
    <div className="message" role="alert">
      <h1>{t('state.crash')}</h1>
      <button type="button" className="button" onClick={() => window.location.reload()}>
        {t('state.reload')}
      </button>
    </div>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <Crash /> : this.props.children;
  }
}
