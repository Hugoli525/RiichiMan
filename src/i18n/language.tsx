import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { formatMessage, type Translate } from './messages';
import { traditionalChinese } from './traditionalChinese';

export const languageNames = { en: 'English', 'zh-Hant': '繁體中文' } as const;
export type Language = keyof typeof languageNames;
const storageKey = 'riichiman.language';
const traditionalRegions = new Set(['TW', 'HK', 'MO']);

function browserLanguage(): Language {
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    try {
      const { language, script, region } = new Intl.Locale(tag);
      if (language === 'en') return 'en';
      if (language === 'zh' && (script === 'Hant' || (!script && region && traditionalRegions.has(region)))) {
        return 'zh-Hant';
      }
    } catch {
      // Skip malformed locale tags and continue through the preference list.
    }
  }
  return 'en';
}

function initialLanguage(): Language {
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved === 'en' || saved === 'zh-Hant') return saved;
  } catch {
    // Browser storage can be unavailable in some contexts.
  }
  return browserLanguage();
}

const translateChinese: Translate = (message, values) =>
  formatMessage(traditionalChinese[message] ?? message, values);

const LanguageContext = createContext({
  language: 'en' as Language,
  t: formatMessage,
  selectLanguage: (_language: Language) => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initialLanguage);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  function selectLanguage(next: Language) {
    setLanguage(next);
    try {
      window.localStorage.setItem(storageKey, next);
    } catch {
      // The selection still works for this visit.
    }
  }

  return (
    <LanguageContext.Provider value={{ language, t: language === 'en' ? formatMessage : translateChinese, selectLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
