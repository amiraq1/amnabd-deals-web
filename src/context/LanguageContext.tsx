import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Lang, Localized } from '@/types';
import { readLanguage, saveLanguage, withLanguageSearch } from '@/lib/languageStorage';
import { LanguageContext, type LanguageContextValue } from './language';

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, updateLanguage] = useState<Lang>(() => readLanguage());

  const setLang = useCallback((next: Lang) => {
    try {
      const search = withLanguageSearch(window.location.search, next, true);
      const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // A blocked History API must not prevent changing the visible language.
    }
    updateLanguage(next);
  }, []);

  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    saveLanguage(lang);
  }, [lang, dir]);

  useEffect(() => {
    const onPopState = () => updateLanguage(readLanguage());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const toggle = useCallback(() => {
    updateLanguage((current) => {
      const next: Lang = current === 'ar' ? 'en' : 'ar';
      try {
        const search = withLanguageSearch(window.location.search, next, true);
        const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
        window.history.replaceState(window.history.state, '', url);
      } catch {
        /* History API may be blocked */
      }
      return next;
    });
  }, []);

  const pick = useCallback((l: Localized) => (l ? l[lang] : ''), [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      dir,
      setLang,
      toggle,
      pick,
    }),
    [lang, dir, setLang, toggle, pick],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}
