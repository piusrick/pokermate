import { useTranslation } from 'react-i18next';
import { findLeaks, validateTargets, type StatsReport } from '@pokermate/stats';
import targetsJson from '../../../../data/stats/targets.json';

const checked = validateTargets(targetsJson);

const ORDER = { high: 0, low: 0, ok: 1, tooFew: 2 } as const;

/** Leak finder (docs/SPEC.md F7): stats by position against data/stats/targets.json. */
export function LeakFinder({ report }: { report: StatsReport }) {
  const { t } = useTranslation();
  if (!checked.ok) {
    return (
      <p role="alert" className="text-red-700">
        {t('stats.leaks.badFile', { error: checked.error })}
      </p>
    );
  }
  const file = checked.file;
  const rows = findLeaks(report, file).sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const flagged = rows.filter((r) => r.status === 'high' || r.status === 'low').length;
  return (
    <section
      aria-labelledby="leaks-title"
      className="mt-6 rounded-2xl bg-panel/90 p-4 ring-1 ring-line"
      data-testid="leak-finder"
    >
      <h2 id="leaks-title" className="font-semibold text-ink">
        {t('stats.leaks.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {t('stats.leaks.summary', { count: flagged })} {t('stats.leaks.placeholder')}
      </p>
      <ul className="mt-3 divide-y divide-line">
        {rows.map((r) => {
          const pos = r.target.position === 'all' ? t('stats.allPositions') : r.target.position;
          const stat = t(`stats.${r.target.stat}`);
          const range = t('stats.leaks.range', { min: r.target.min, max: r.target.max });
          return (
            <li
              key={`${r.target.stat}|${r.target.position}`}
              className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              data-status={r.status}
            >
              <span className="text-ink">
                {r.status === 'tooFew'
                  ? t('stats.leaks.rowNoValue', { pos, stat, range })
                  : t('stats.leaks.row', { pos, stat, value: r.value, range })}
              </span>
              <span
                className={
                  'rounded-full px-2 py-0.5 text-xs font-semibold ' +
                  (r.status === 'high' || r.status === 'low'
                    ? 'bg-amber-100 text-amber-900'
                    : r.status === 'ok'
                      ? 'bg-accent-soft text-accent-strong'
                      : 'text-muted')
                }
              >
                {r.status === 'tooFew'
                  ? r.hands < file.minHands
                    ? t('stats.leaks.tooFew', { hands: r.hands, min: file.minHands })
                    : t('stats.leaks.tooFewChances', { chances: r.chances, min: file.minChances })
                  : t(`stats.leaks.${r.status}`)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
