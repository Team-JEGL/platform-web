import { useLayoutEffect, useState, type ReactNode } from 'react';
import type { AppearanceMode, Preferences } from '../../shared/api/types';
import { LanguageContext } from '../../shared/i18n/context';
import { languageOf, localeTags } from '../../shared/i18n/messages';
import { useMyProfile, useUpdateProfile } from '../profile/profileQueries';
import { PreferencesContext, type DisplayPreferences } from './context';

const STORAGE_KEY = 'ggyaal.display';
const MODES: AppearanceMode[] = ['LIGHT', 'DARK', 'SYSTEM'];

function readStored(): DisplayPreferences {
  let stored: Partial<DisplayPreferences> = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {};
  } catch {
    // Storage can be blocked or hold something else; the browser defaults still work.
  }
  return {
    language: languageOf(stored.language ?? navigator.language),
    appearanceMode: MODES.find((mode) => mode === stored.appearanceMode) ?? 'SYSTEM',
  };
}

/**
 * Preferences the account returns win once loaded. This device's copy covers visitors, the first
 * paint, and the theme for as long as web-bff leaves it out of its responses.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState(readStored);
  const profile = useMyProfile().data?.data;
  const save = useUpdateProfile();

  const account: Partial<Preferences> = {
    ...profile?.preferences,
    ...(save.isPending ? save.variables.patch.preferences : {}),
  };
  const language = account.locale ? languageOf(account.locale) : stored.language;
  const appearanceMode = account.appearanceMode ?? stored.appearanceMode;

  // Follow the account's choice, so that logging out does not switch the screen back.
  if (stored.language !== language || stored.appearanceMode !== appearanceMode) {
    setStored({ language, appearanceMode });
  }

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = appearanceMode.toLowerCase();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ language, appearanceMode }));
    } catch {
      // Not remembering the choice on this device is acceptable.
    }
  }, [language, appearanceMode]);

  function update(change: Partial<DisplayPreferences>) {
    setStored({ language, appearanceMode, ...change });
    if (!profile) return;
    const preferences: Partial<Preferences> = {};
    if (change.language) preferences.locale = localeTags[change.language];
    if (change.appearanceMode) preferences.appearanceMode = change.appearanceMode;
    save.mutate({ patch: { preferences } });
  }

  return (
    <PreferencesContext value={{ language, appearanceMode, update, failed: save.isError }}>
      <LanguageContext value={language}>{children}</LanguageContext>
    </PreferencesContext>
  );
}
