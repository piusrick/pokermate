import { useEffect, useState } from 'react';
import { COACH_MODES, useCoachSettings } from '../coach/settings';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { getProfile, PROFILE_IDS, type Difficulty } from '@pokermate/bots';
import {
  BIG_BLIND,
  defaultSetup,
  MAX_BOT_DELAY_MS,
  MAX_STACK_BB,
  MIN_STACK_BB,
  normalizeSetup,
  SMALL_BLIND,
  TABLE_SIZES,
  type PlaySetup as Setup,
  type SeatChoice,
  type TableSize,
} from '../game/setup';
import { dealFirstHand } from '../game/store';
import { useSettings } from '../settings/store';

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

const chip = (on: boolean) =>
  'min-h-11 rounded-xl border-2 px-4 font-medium transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  (on
    ? 'border-accent bg-accent-soft text-accent-strong'
    : 'border-line bg-panel text-ink hover:border-accent/60');

export function PlaySetup() {
  const { t, i18n } = useTranslation();
  const num = (n: number) => new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en').format(n);
  const navigate = useNavigate();
  const [setup, setSetup] = useState<Setup>(() => {
    const prefs = useSettings.getState();
    return normalizeSetup({
      ...defaultSetup(),
      stackBb: prefs.defaultStackBb,
      botDelayMs: prefs.defaultBotDelayMs,
    });
  });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  const coachMode = useCoachSettings((s) => s.mode);
  const setCoachMode = useCoachSettings((s) => s.setMode);
  useEffect(() => {
    if (!useCoachSettings.getState().loaded) void useCoachSettings.getState().load();
    // Fetch the table screen now, so the first tap on Start game opens it without a wait
    // (on a phone over Wi-Fi the wait made it look as if the tap had not worked).
    // Only a head start: if it fails (leaving the page cuts it off, or the network drops), opening
    // the table asks for it again and reports any real problem there.
    import('./TableScreen').catch(() => undefined);
  }, []);
  const update = (patch: Partial<Setup>) => setSetup((s) => normalizeSetup({ ...s, ...patch }));

  const start = async () => {
    setStarting(true);
    setStartFailed(false);
    try {
      await dealFirstHand(setup);
    } catch (e) {
      console.error(e);
      setStarting(false);
      setStartFailed(true);
      return;
    }
    void navigate('/play/table');
  };

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-bold text-ink">{t('setup.title')}</h1>
      <form
        className="mt-6 space-y-7"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('setup.tableSize')}</legend>
          <div className="flex flex-wrap gap-2">
            {TABLE_SIZES.map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={setup.tableSize === n}
                className={chip(setup.tableSize === n)}
                onClick={() => update({ tableSize: n as TableSize })}
              >
                {t(`setup.sizes.${n}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="stack" className="font-semibold text-ink">
            {t('setup.stack')}:{' '}
            {setup.amountDisplay === 'chips'
              ? t('setup.stackChips', { chips: num(setup.stackBb * BIG_BLIND), bb: setup.stackBb })
              : t('setup.stackValue', { bb: setup.stackBb })}
          </label>
          <input
            id="stack"
            type="range"
            min={MIN_STACK_BB}
            max={MAX_STACK_BB}
            step={10}
            value={setup.stackBb}
            onChange={(e) => update({ stackBb: Number(e.target.value) })}
            className="mt-2 h-11 w-full accent-[var(--color-accent)]"
          />
          <p className="text-sm text-muted">
            {t('setup.stackHint')} ·{' '}
            {t('setup.blinds', { sb: num(SMALL_BLIND), bb: num(BIG_BLIND) })}
          </p>
          <label className="mt-3 flex min-h-11 items-center gap-3 text-ink">
            <input
              type="checkbox"
              checked={setup.autoTopUp}
              onChange={(e) => update({ autoTopUp: e.target.checked })}
              className="size-5 accent-[var(--color-accent)]"
            />
            {t('setup.autoTopUp')}
          </label>
          <p className="text-sm text-muted">{t('setup.autoTopUpHint')}</p>
        </div>

        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('setup.bots')}</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {setup.bots.map((choice, i) => (
              <label
                key={i}
                className="flex items-center justify-between gap-3 rounded-xl bg-panel p-2 ring-1 ring-line"
              >
                <span className="text-ink">{t('setup.seat', { n: i + 1 })}</span>
                <select
                  value={choice}
                  onChange={(e) => {
                    const bots = [...setup.bots];
                    bots[i] = e.target.value as SeatChoice;
                    update({ bots });
                  }}
                  className="min-h-11 rounded-lg border border-line bg-panel px-2"
                >
                  <option value="random">{t('setup.random')}</option>
                  {PROFILE_IDS.map((id) => (
                    <option key={id} value={id}>
                      {t(getProfile(id).nameKey)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <button
            type="button"
            className="mt-2 text-sm font-medium text-accent-strong underline"
            onClick={() => update({ bots: setup.bots.map(() => 'random') })}
          >
            {t('setup.allRandom')}
          </button>
        </fieldset>

        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('setup.difficulty')}</legend>
          <div className="flex gap-2">
            {DIFFICULTIES.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={setup.difficulty === d}
                className={chip(setup.difficulty === d)}
                onClick={() => update({ difficulty: d })}
              >
                {t(`setup.difficulties.${d}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="speed" className="font-semibold text-ink">
            {t('setup.speed')}: {t('setup.speedValue', { s: setup.botDelayMs / 1000 })}
          </label>
          <input
            id="speed"
            type="range"
            min={0}
            max={MAX_BOT_DELAY_MS}
            step={100}
            value={setup.botDelayMs}
            onChange={(e) => update({ botDelayMs: Number(e.target.value) })}
            className="mt-2 h-11 w-full accent-[var(--color-accent)]"
          />
          <p className="text-sm text-muted">{t('setup.speedHint')}</p>
        </div>

        <fieldset>
          <legend className="mb-2 font-semibold text-ink">{t('setup.display')}</legend>
          <div className="flex flex-wrap gap-2">
            {(['chips', 'bb'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={setup.amountDisplay === mode}
                className={chip(setup.amountDisplay === mode)}
                onClick={() => update({ amountDisplay: mode })}
              >
                {t(mode === 'chips' ? 'setup.displayChips' : 'setup.displayBb')}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
            <input
              type="checkbox"
              checked={setup.chatter}
              onChange={(e) => update({ chatter: e.target.checked })}
              className="size-5 accent-[var(--color-accent)]"
            />
            {t('setup.chatter')}
          </label>
          <p className="text-sm text-muted">{t('setup.chatterHint')}</p>
        </div>

        <fieldset>
          <legend className="font-semibold text-ink">{t('coach.mode')}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {COACH_MODES.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={coachMode === m}
                className={chip(coachMode === m)}
                onClick={() => void setCoachMode(m)}
              >
                {t(`coach.modes.${m}`)}
              </button>
            ))}
          </div>
          <p className="mt-1 text-sm text-muted">{t('coach.modeHint')}</p>
        </fieldset>

        <button
          type="submit"
          disabled={starting}
          aria-busy={starting}
          className="min-h-14 w-full rounded-2xl bg-accent text-lg font-semibold text-white hover:bg-accent-deep disabled:opacity-50"
        >
          {starting ? t('setup.starting') : t('setup.start')}
        </button>
        {startFailed && (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {t('setup.startFailed')}
          </p>
        )}
      </form>
    </div>
  );
}
