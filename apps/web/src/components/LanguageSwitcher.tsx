import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Language } from '@pokermate/shared';
import { applyLanguage } from '../i18n';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  const choose = (language: Language) => {
    void i18n.changeLanguage(language);
    applyLanguage(language);
  };

  return (
    <div role="group" aria-label={t('language.label')} className="flex flex-wrap gap-2">
      {SUPPORTED_LANGUAGES.map((language) => {
        const active = i18n.resolvedLanguage === language;
        return (
          <button
            key={language}
            type="button"
            lang={language}
            aria-pressed={active}
            onClick={() => choose(language)}
            className={
              'min-h-11 min-w-11 rounded-lg border px-4 py-2 text-base font-medium transition-colors duration-150 ' +
              (active
                ? 'border-accent bg-accent text-white'
                : 'border-accent/40 bg-white text-ink hover:border-accent')
            }
          >
            {t(`language.names.${language}`)}
          </button>
        );
      })}
    </div>
  );
}
