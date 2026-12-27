import { useId } from 'react';
import type { AppearanceMode } from '../../shared/api/types';
import { useI18n } from '../../shared/i18n/context';
import type { Language } from '../../shared/i18n/messages';
import { usePreferences } from './context';

const languages: { value: Language; label: string }[] = [
  { value: 'ko', label: '한국어' },
  { value: 'en', label: 'English' },
];
const modes: AppearanceMode[] = ['SYSTEM', 'LIGHT', 'DARK'];

export function PreferenceControls() {
  const { t } = useI18n();
  const { language, appearanceMode, update, failed } = usePreferences();
  const id = useId();
  return (
    <div className="preferences">
      <label htmlFor={`${id}-language`}>{t('pref.language')}</label>
      <select
        id={`${id}-language`}
        value={language}
        onChange={(event) => update({ language: event.target.value as Language })}
      >
        {languages.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label htmlFor={`${id}-theme`}>{t('pref.theme')}</label>
      <select
        id={`${id}-theme`}
        value={appearanceMode}
        onChange={(event) => update({ appearanceMode: event.target.value as AppearanceMode })}
      >
        {modes.map((mode) => (
          <option key={mode} value={mode}>
            {t(`pref.${mode}`)}
          </option>
        ))}
      </select>
      {failed && (
        <p className="field-error" role="alert">
          {t('pref.failed')}
        </p>
      )}
    </div>
  );
}
