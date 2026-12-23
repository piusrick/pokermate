import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { COACH_MODES, useCoachSettings, type CoachMode } from './settings';

/** The coach box: title, "Reference only" badge and the mode menu, used at the table and in drills. */
export function CoachFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const mode = useCoachSettings((s) => s.mode);
  const setMode = useCoachSettings((s) => s.setMode);
  return (
    <section
      aria-labelledby="coach-title"
      data-testid="coach-panel"
      className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line"
    >
      <div className="mb-2 flex items-center gap-2">
        <h2 id="coach-title" className="text-sm font-semibold text-ink">
          {t('coach.title')}
        </h2>
        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          {t('coach.referenceOnly')}
        </span>
        <select
          aria-label={t('coach.mode')}
          className="ml-auto min-h-8 max-w-full min-w-0 rounded-lg border border-line bg-panel px-1.5 py-0.5 text-xs text-ink"
          value={mode}
          onChange={(e) => void setMode(e.target.value as CoachMode)}
        >
          {COACH_MODES.map((m) => (
            <option key={m} value={m}>
              {t(`coach.modes.${m}`)}
            </option>
          ))}
        </select>
      </div>
      {children}
    </section>
  );
}
