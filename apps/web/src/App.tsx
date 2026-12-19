import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from './components/LanguageSwitcher';

export function App() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-surface p-8 font-sans text-ink">
      <h1 className="text-4xl font-semibold text-accent-strong">{t('app.name')}</h1>
      <p className="text-lg">{t('shell.tagline')}</p>
      <p className="text-muted">{t('shell.playMoneyNotice')}</p>
      <section className="flex flex-col items-center gap-3">
        <h2 className="text-sm font-medium uppercase tracking-wide text-muted">
          {t('language.label')}
        </h2>
        <LanguageSwitcher />
      </section>
    </main>
  );
}
