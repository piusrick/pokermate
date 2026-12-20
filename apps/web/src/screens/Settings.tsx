import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { COACH_MODES, useCoachSettings } from '../coach/settings';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { BIG_BLIND, MAX_BOT_DELAY_MS, MAX_STACK_BB, MIN_STACK_BB } from '../game/setup';
import { BackupPanel } from '../settings/BackupPanel';
import { NicknameField } from '../settings/NicknameField';
import { MOTIONS, THEMES, useSettings } from '../settings/store';
import { Card } from '../table/Card';
import { chip, section } from '../settings/ui';

/** Settings (docs/SPEC.md F9). Every change is saved straight away. */
export function Settings() {
  const { t, i18n } = useTranslation();
  const num = (n: number) => new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en').format(n);
  const s = useSettings();
  const coachMode = useCoachSettings((c) => c.mode);
  useEffect(() => {
    if (!useCoachSettings.getState().loaded) void useCoachSettings.getState().load();
  }, []);

  return (
    <div className="mx-auto max-w-2xl space-y-5 p-6">
      <h1 className="text-2xl font-bold text-ink">{t('settings.title')}</h1>

      <section aria-labelledby="lang-title" className={section}>
        <h2 id="lang-title" className="mb-3 text-lg font-semibold text-ink">
          {t('language.label')}
        </h2>
        <LanguageSwitcher />
      </section>

      <section aria-labelledby="look-title" className={`${section} space-y-5`}>
        <h2 id="look-title" className="text-lg font-semibold text-ink">
          {t('settings.look')}
        </h2>
        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('settings.theme')}</legend>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                aria-pressed={s.theme === theme}
                className={chip(s.theme === theme)}
                onClick={() => void s.set({ theme })}
              >
                {t(`settings.themes.${theme}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
            <input
              type="checkbox"
              checked={s.fourColour}
              onChange={(e) => void s.set({ fourColour: e.target.checked })}
              className="size-5 accent-[var(--color-accent)]"
            />
            {t('settings.fourColour')}
          </label>
          <div className="mt-2 flex gap-2" data-testid="deck-preview">
            {(['As', 'Kh', 'Qd', 'Jc'] as const).map((c) => (
              <Card key={c} card={c} />
            ))}
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('settings.motion')}</legend>
          <div className="flex flex-wrap gap-2">
            {MOTIONS.map((motion) => (
              <button
                key={motion}
                type="button"
                aria-pressed={s.motion === motion}
                className={chip(s.motion === motion)}
                onClick={() => void s.set({ motion })}
              >
                {t(`settings.motions.${motion}`)}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
            <input
              type="checkbox"
              checked={s.sound}
              onChange={(e) => void s.set({ sound: e.target.checked })}
              className="size-5 accent-[var(--color-accent)]"
            />
            {t('settings.sound')}
          </label>
          <p className="text-sm text-muted">{t('settings.soundHint')}</p>
        </div>
      </section>

      <section aria-labelledby="play-title" className={`${section} space-y-5`}>
        <h2 id="play-title" className="text-lg font-semibold text-ink">
          {t('settings.playDefaults')}
        </h2>
        <div>
          <label htmlFor="default-stack" className="font-semibold text-ink">
            {t('setup.stack')}:{' '}
            {t('setup.stackChips', {
              chips: num(s.defaultStackBb * BIG_BLIND),
              bb: s.defaultStackBb,
            })}
          </label>
          <input
            id="default-stack"
            type="range"
            min={MIN_STACK_BB}
            max={MAX_STACK_BB}
            step={10}
            value={s.defaultStackBb}
            onChange={(e) => void s.set({ defaultStackBb: Number(e.target.value) })}
            className="mt-2 h-11 w-full accent-[var(--color-accent)]"
          />
        </div>
        <div>
          <label htmlFor="default-speed" className="font-semibold text-ink">
            {t('setup.speed')}: {t('setup.speedValue', { s: s.defaultBotDelayMs / 1000 })}
          </label>
          <input
            id="default-speed"
            type="range"
            min={0}
            max={MAX_BOT_DELAY_MS}
            step={100}
            value={s.defaultBotDelayMs}
            onChange={(e) => void s.set({ defaultBotDelayMs: Number(e.target.value) })}
            className="mt-2 h-11 w-full accent-[var(--color-accent)]"
          />
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('coach.mode')}</legend>
          <div className="flex flex-wrap gap-2">
            {COACH_MODES.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={coachMode === m}
                className={chip(coachMode === m)}
                onClick={() => void useCoachSettings.getState().setMode(m)}
              >
                {t(`coach.modes.${m}`)}
              </button>
            ))}
          </div>
        </fieldset>
      </section>

      <section aria-labelledby="you-title" className={section}>
        <h2 id="you-title" className="mb-3 text-lg font-semibold text-ink">
          {t('settings.you')}
        </h2>
        <NicknameField />
      </section>

      <BackupPanel />

      <section className={section}>
        <Link to="/settings/about" className="font-semibold text-accent-strong underline">
          {t('about.title')}
        </Link>
        <p className="mt-1 text-sm text-muted">{t('about.linkHint')}</p>
      </section>
    </div>
  );
}
