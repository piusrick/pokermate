import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type Language } from '@pokermate/shared';
import { applyLanguage, switchLanguage } from '../i18n';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();

  const choose = (language: Language) => {
    void switchLanguage(i18n, language);
    applyLanguage(language);
  };

  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3"
    >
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
              'flex min-h-14 items-center justify-center gap-2 rounded-2xl border-2 px-4 py-3 text-lg font-medium transition-colors duration-150 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
              (active
                ? 'border-accent bg-accent-soft text-accent-strong'
                : 'border-line bg-panel text-ink hover:border-accent/60 hover:bg-accent-soft/50')
            }
          >
            <span
              aria-hidden="true"
              className={
                'flex size-5 items-center justify-center rounded-full border-2 text-xs ' +
                (active ? 'border-accent bg-accent text-white' : 'border-line')
              }
            >
              {active ? '✓' : ''}
            </span>
            {t(`language.names.${language}`)}
          </button>
        );
      })}
    </div>
  );
}
