import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Logo } from '../components/Logo';
import { NicknameField } from '../settings/NicknameField';
import { useSettings } from '../settings/store';
import { primary, quiet } from '../settings/ui';

type Step = 'language' | 'welcome' | 'nickname';

/**
 * First run (docs/SPEC.md flow 1): language, then the play-money welcome with the 18+
 * confirmation, then a nickname. The app stays behind this screen until 18+ is confirmed.
 */
export function FirstRun({ now = () => new Date().toISOString() }: { now?: () => string }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>('language');
  const [adult, setAdult] = useState(false);
  const finish = () => void useSettings.getState().set({ ageConfirmedAt: now() });

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-surface via-accent-soft/40 to-mint p-6 font-sans text-ink">
      <main className="animate-rise w-full max-w-xl rounded-3xl bg-panel/95 p-8 shadow-lg sm:p-10">
        <div className="mb-5 flex justify-center">
          <Logo />
        </div>
        <p className="mb-4 text-center text-sm text-muted">
          {t('firstRun.step', {
            n: step === 'language' ? 1 : step === 'welcome' ? 2 : 3,
            total: 3,
          })}
        </p>

        {step === 'language' && (
          <section aria-labelledby="fr-title">
            <h1 id="fr-title" className="mb-4 text-center text-2xl font-bold">
              {t('language.choose')}
            </h1>
            <LanguageSwitcher />
            <div className="mt-6 flex justify-end">
              <button type="button" className={primary} onClick={() => setStep('welcome')}>
                {t('firstRun.next')}
              </button>
            </div>
          </section>
        )}

        {step === 'welcome' && (
          <section aria-labelledby="fr-title">
            <h1 id="fr-title" className="text-center text-2xl font-bold">
              {t('firstRun.welcomeTitle')}
            </h1>
            <p className="mt-3 text-ink">{t('about.playMoney')}</p>
            <p className="mt-2 text-ink">{t('about.adults')}</p>
            <label className="mt-5 flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="checkbox"
                checked={adult}
                onChange={(e) => setAdult(e.target.checked)}
                className="size-5 accent-[var(--color-accent)]"
              />
              {t('firstRun.confirmAdult')}
            </label>
            <div className="mt-6 flex justify-between gap-2">
              <button type="button" className={quiet} onClick={() => setStep('language')}>
                {t('firstRun.back')}
              </button>
              <button
                type="button"
                className={primary}
                disabled={!adult}
                onClick={() => setStep('nickname')}
              >
                {t('firstRun.next')}
              </button>
            </div>
          </section>
        )}

        {step === 'nickname' && (
          <section aria-labelledby="fr-title">
            <h1 id="fr-title" className="mb-4 text-center text-2xl font-bold">
              {t('firstRun.nicknameTitle')}
            </h1>
            <NicknameField onSaved={finish} saveLabel={t('firstRun.finish')} />
            <div className="mt-6 flex justify-between gap-2">
              <button type="button" className={quiet} onClick={() => setStep('welcome')}>
                {t('firstRun.back')}
              </button>
              <button type="button" className={quiet} onClick={finish}>
                {t('firstRun.skip')}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
