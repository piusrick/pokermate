import { useTranslation } from 'react-i18next';
import type { PlayerView } from '@pokermate/engine';
import { chip } from '../settings/ui';
import { useSeatName } from '../table/format';

const RUNS = [1, 2, 3] as const;

interface Props {
  view: PlayerView;
  mySeat: number | null;
  /** Picks so far, by seat. */
  picks: Record<number, number>;
  secondsLeft: number;
  onPick: (runs: number) => void;
}

/** All-in with cards to come: the players still in agree to run it once, twice or three times. */
export function RunChoice({ view, mySeat, picks, secondsLeft, onPick }: Props) {
  const { t } = useTranslation();
  const name = useSeatName();
  const choosers = view.players.filter((p) => !p.folded).map((p) => p.seat);
  const mine = mySeat !== null && choosers.includes(mySeat);
  return (
    <section
      aria-labelledby="run-choice-title"
      data-testid="run-choice"
      className="mx-auto mt-4 max-w-xl rounded-2xl bg-panel p-4 text-center ring-1 ring-line phone:fixed phone:inset-x-0 phone:bottom-[calc(3.6rem+env(safe-area-inset-bottom))] phone:z-20 phone:mt-0 phone:max-w-none phone:rounded-none phone:p-2 short:bottom-2 short:left-auto short:right-2 short:w-72 short:rounded-2xl"
    >
      <h2 id="run-choice-title" className="font-semibold text-ink">
        {t(mine ? 'rooms.runs.title' : 'rooms.runs.watch')}
      </h2>
      {mine && (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {RUNS.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={picks[mySeat] === n}
              className={chip(picks[mySeat] === n)}
              onClick={() => onPick(n)}
            >
              {t(`rooms.runs.times.${n}`)}
            </button>
          ))}
        </div>
      )}
      <ul
        aria-live="polite"
        className="mt-2 flex flex-wrap justify-center gap-x-4 text-sm text-ink"
        data-testid="run-picks"
      >
        {choosers.map((seat) => (
          <li key={seat}>
            {t('rooms.runs.pick', {
              name: name(seat),
              pick: t(picks[seat] ? `rooms.runs.times.${picks[seat]}` : 'rooms.runs.none'),
            })}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-muted">{t('rooms.runs.rule')}</p>
      <p
        role="timer"
        className={`text-sm font-semibold ${secondsLeft <= 5 ? 'text-red-700' : 'text-ink'}`}
      >
        {t('rooms.runs.timeLeft', { s: secondsLeft })}
      </p>
    </section>
  );
}
