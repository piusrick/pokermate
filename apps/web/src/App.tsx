import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { Logo } from './components/Logo';

export function App() {
  const { t } = useTranslation();

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-surface via-accent-soft/40 to-mint p-6 font-sans text-ink">
      <div className="animate-rise w-full max-w-xl rounded-3xl bg-white/90 p-8 text-center shadow-[0_20px_60px_-20px_rgba(15,80,75,0.25)] sm:p-10">
        <div className="mb-5 flex justify-center">
          <Logo />
        </div>
        <p className="sr-only">{t('app.name')}</p>
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          {t('shell.welcome')}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-lg leading-relaxed text-muted">
          {t('shell.subtitle')}
        </p>
        <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-strong">
          <span aria-hidden="true">●</span>
          {t('shell.badge')}
        </p>

        <section className="mt-8 text-left">
          <h2 className="mb-3 text-base font-semibold text-ink">{t('language.choose')}</h2>
          <LanguageSwitcher />
          <p className="mt-3 text-sm text-muted">{t('language.hint')}</p>
        </section>
      </div>
    </main>
  );
}
