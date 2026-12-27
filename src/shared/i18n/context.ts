import { createContext, useContext } from 'react';
import { localeTags, messages, type Language, type MessageKey } from './messages';

export const LanguageContext = createContext<Language>('ko');

export type Translate = (key: MessageKey, values?: Record<string, string | number>) => string;

export function translate(
  language: Language,
  key: MessageKey,
  values: Record<string, string | number> = {},
): string {
  return messages[language][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in values ? String(values[name]) : placeholder,
  );
}

export function useI18n() {
  const language = useContext(LanguageContext);
  const t: Translate = (key, values) => translate(language, key, values);
  return {
    language,
    t,
    number: (value: number) => value.toLocaleString(localeTags[language]),
    instant: (value: string) =>
      new Date(value).toLocaleDateString(localeTags[language], { dateStyle: 'medium' }),
    /** A calendar date without a time; reading it as UTC keeps the day from shifting. */
    date: (value: string) =>
      new Date(`${value}T00:00:00Z`).toLocaleDateString(localeTags[language], {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }),
  };
}
