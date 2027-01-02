import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { db, type DrillAttempt } from '../db/database';
import { drillReport, type AccuracyRow } from './drillStats';

const W = 640;
const H = 200;
const PAD = { left: 44, right: 16, top: 12, bottom: 28 };

/** Accuracy per day as a plain SVG line, 0 to 100%. */
function AccuracyChart({ days }: { days: AccuracyRow[] }) {
  const { t } = useTranslation();
  const [hover, setHover] = useState<number | null>(null);
  const n = days.length;
  const x = (i: number) =>
    n === 1
      ? (PAD.left + W - PAD.right) / 2
      : PAD.left + (i / (n - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((100 - v) / 100) * (H - PAD.top - PAD.bottom);
  const path = days.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.accuracy ?? 0)}`).join(' ');
  const shown = days[hover ?? n - 1]!;
  const dmy = (iso: string) => iso.split('-').reverse().join('/');
  return (
    <figure>
      <p className="text-sm text-ink" aria-live="polite" data-testid="accuracy-readout">
        {t('stats.drills.readout', {
          day: dmy(shown.key),
          pct: shown.accuracy,
          count: shown.answered,
        })}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 h-auto w-full"
        role="img"
        aria-label={t('stats.drills.chartLabel', { n })}
        data-testid="accuracy-chart"
        data-points={days.map((d) => d.accuracy).join(',')}
      >
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(v)}
              y2={y(v)}
              className="stroke-line"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y(v)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted text-[11px]"
            >
              {v}%
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 8} className="fill-muted text-[11px]">
          {dmy(days[0]!.key)}
        </text>
        {n > 1 && (
          <text x={W - PAD.right} y={H - 8} textAnchor="end" className="fill-muted text-[11px]">
            {dmy(days[n - 1]!.key)}
          </text>
        )}
        <path
          d={path}
          fill="none"
          className="stroke-accent"
          strokeWidth={2}
          strokeLinejoin="round"
        />
        {days.map((d, i) => (
          <g key={d.key}>
            {/* A larger invisible target than the dot, for hover and focus. */}
            <circle
              cx={x(i)}
              cy={y(d.accuracy ?? 0)}
              r={14}
              fill="transparent"
              tabIndex={0}
              aria-label={t('stats.drills.readout', {
                day: dmy(d.key),
                pct: d.accuracy,
                count: d.answered,
              })}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            />
            <circle
              cx={x(i)}
              cy={y(d.accuracy ?? 0)}
              r={hover === i ? 6 : 4}
              className="pointer-events-none fill-accent stroke-panel"
              strokeWidth={2}
            />
          </g>
        ))}
      </svg>
    </figure>
  );
}

function Table({
  title,
  rows,
  label,
}: {
  title: string;
  rows: AccuracyRow[];
  label: (k: string) => string;
}) {
  const { t } = useTranslation();
  if (rows.length === 0) return null;
  return (
    <table className="w-full text-sm">
      <caption className="mb-1 text-left font-semibold text-ink">{title}</caption>
      <thead>
        <tr className="text-left text-muted">
          <th className="py-1 font-medium">{t('stats.drills.what')}</th>
          <th className="py-1 text-right font-medium">{t('drills.hub.answered')}</th>
          <th className="py-1 text-right font-medium">{t('drills.stat.accuracy')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t border-line" data-testid={`drill-row-${r.key}`}>
            <td className="py-1.5 text-ink">{label(r.key)}</td>
            <td className="py-1.5 text-right text-ink">{r.answered}</td>
            <td className="py-1.5 text-right font-semibold text-ink">
              {r.accuracy === null ? '–' : `${r.accuracy}%`}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Drill accuracy on the Stats screen: by drill type, by position and spot, and over time. */
export function DrillAccuracy() {
  const { t } = useTranslation();
  const [attempts, setAttempts] = useState<DrillAttempt[] | null>(null);
  useEffect(() => {
    let live = true;
    db()
      .drillAttempts.orderBy('at')
      .toArray()
      .then((a) => live && setAttempts(a))
      .catch(() => live && setAttempts([]));
    return () => {
      live = false;
    };
  }, []);
  const rep = useMemo(() => drillReport(attempts ?? []), [attempts]);
  if (attempts === null) return null;
  return (
    <section
      className="mt-6 rounded-2xl bg-panel/90 p-4 ring-1 ring-line"
      data-testid="drill-accuracy"
    >
      <h2 className="font-semibold text-ink">{t('stats.drills.title')}</h2>
      {attempts.length === 0 ? (
        <p className="mt-2 text-muted">{t('stats.drills.empty')}</p>
      ) : (
        <>
          <div className="mt-3 grid gap-6 md:grid-cols-3">
            <Table
              title={t('stats.drills.byDrill')}
              rows={rep.byDrill}
              label={(k) =>
                t(k === 'preflop' || k === 'postflop' ? `drills.${k}.title` : `odds.drills.${k}`)
              }
            />
            <Table
              title={t('stats.drills.byPosition')}
              rows={rep.byPosition}
              label={(k) => t(`positions.${k}`)}
            />
            <Table
              title={t('stats.drills.bySpot')}
              rows={rep.bySpot}
              label={(k) => t(k === 'other' ? 'stats.drills.otherSpot' : `drills.groups.${k}`)}
            />
          </div>
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-ink">{t('stats.drills.overTime')}</h3>
            <AccuracyChart days={rep.byDay} />
          </div>
        </>
      )}
    </section>
  );
}
