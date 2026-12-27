import { createContext, useContext } from 'react';
import type { AppearanceMode } from '../../shared/api/types';
import type { Language } from '../../shared/i18n/messages';

export interface DisplayPreferences {
  language: Language;
  appearanceMode: AppearanceMode;
}

export interface PreferencesValue extends DisplayPreferences {
  update: (change: Partial<DisplayPreferences>) => void;
  failed: boolean;
}

export const PreferencesContext = createContext<PreferencesValue | null>(null);

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('PreferencesProvider is missing.');
  return value;
}
