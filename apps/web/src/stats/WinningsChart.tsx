import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export interface ChartPoint {
  /** Running total in chips after this hand. */
  net: number;
  netBb: number;
}

/** Big blinds to one decimal, rounding the size (as History and Stats do): -49.15 is "-49.2". */
const bbText = (v: number) =>
  `${v > 0 ? '+' : v < 0 ? '-' : ''}${Math.round(Math.abs(v) * 10) / 10}`;

const W = 640;
const H = 240;
const PAD = { left: 64, right: 16, top: 16, bottom: 32 };

/** Round a span up to a tidy tick step (1, 2 or 5 times a power of ten). */
function niceStep(span: number, ticks = 4): number {
  const raw = Math.max(span, 1) / ticks;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/**
 * Cumulative winnings as a plain SVG line (no chart library). Hand 0 is the starting point at 0.
 * Hover or focus shows the hand number and running total.
 */
export function WinningsChart({
  points,
  adjusted,
}: {
  points: readonly ChartPoint[];
  /** Running all-in adjusted result in chips, one per point (the luck-adjusted line). */
  adjusted?: readonly number[];
}) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.resolvedLanguage ?? 'en');
  const [hover, setHover] = useState<number | null>(null);
  if (points.length === 0) return <p className="text-muted">{t('stats.chartEmpty')}</p>;

  const series = [0, ...points.map((p) => p.net)];
  const luck = adjusted && adjusted.length === points.length ? [0, ...adjusted] : null;
  const all = luck ? [...series, ...luck] : series;
  const step = niceStep(Math.max(...all, 0) - Math.min(...all, 0));
  const top = Math.ceil(Math.max(...all, 0) / step) * step || step;
  const bottom = Math.floor(Math.min(...all, 0) / step) * step;
  const x = (i: number) =>
    PAD.left + (i / Math.max(1, series.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((top - v) / (top - bottom)) * (H - PAD.top - PAD.bottom);
  const ticks: number[] = [];
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(v);
  const toPath = (vs: readonly number[]) =>
    vs.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ');
  const path = toPath(series);
  const last = series.length - 1;
  const shown = hover ?? last;
  const sign = (v: number) => (v > 0 ? '+' : '');

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * last);
    setHover(Math.max(0, Math.min(last, i)));
  };

  return (
    <figure>
      <p
        id="chart-readout"
        className="text-sm text-ink"
        aria-live="polite"
        data-testid="chart-readout"
      >
        {t('stats.chartReadout', {
          n: shown,
          amount: `${sign(series[shown]!)}${fmt.format(series[shown]!)}`,
          bb: shown === 0 ? '0' : bbText(points[shown - 1]!.netBb),
        })}
        {luck && (
          <span data-testid="chart-luck">
            {' · '}
            {t('stats.luckReadout', {
              amount: `${sign(Math.round(luck[shown]!))}${fmt.format(Math.round(luck[shown]!))}`,
            })}
          </span>
        )}
      </p>
      {luck && (
        <p className="flex flex-wrap gap-4 text-xs text-muted">
          <span className="flex items-center gap-1">
            <span aria-hidden="true" className="inline-block h-0.5 w-5 bg-accent" />
            {t('stats.legendActual')}
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block h-0 w-5 border-t-2 border-dashed border-amber-700"
            />
            {t('stats.legendLuck')}
          </span>
        </p>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-1 h-auto w-full touch-none rounded-lg focus-visible:outline-3 focus-visible:outline-accent"
        role="img"
        aria-label={t('stats.chartLabel', { n: points.length })}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
        tabIndex={0}
        aria-describedby="chart-readout"
        onKeyDown={(e) => {
          // Left and right arrows step through the hands; Home and End jump.
          const at = hover ?? last;
          const to =
            e.key === 'ArrowLeft'
              ? at - 1
              : e.key === 'ArrowRight'
                ? at + 1
                : e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? last
                    : null;
          if (to === null) return;
          e.preventDefault();
          setHover(Math.max(0, Math.min(last, to)));
        }}
        data-testid="winnings-chart"
        data-points={series.join(',')}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(v)}
              y2={y(v)}
              className={v === 0 ? 'stroke-muted' : 'stroke-line'}
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={y(v)}
              textAnchor="end"
              dominantBaseline="middle"
              className="fill-muted text-[11px]"
            >
              {fmt.format(v)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={H - 8} className="fill-muted text-[11px]">
          0
        </text>
        <text x={W - PAD.right} y={H - 8} textAnchor="end" className="fill-muted text-[11px]">
          {t('stats.handsAxis', { n: last })}
        </text>
        {luck && (
          <path
            d={toPath(luck)}
            fill="none"
            className="stroke-amber-700"
            strokeWidth={2}
            strokeDasharray="6 4"
            data-testid="luck-line"
          />
        )}
        <path
          d={path}
          fill="none"
          className="stroke-accent"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {hover !== null && (
          <line
            x1={x(hover)}
            x2={x(hover)}
            y1={PAD.top}
            y2={H - PAD.bottom}
            className="stroke-muted"
            strokeDasharray="3 3"
          />
        )}
        <circle
          cx={x(shown)}
          cy={y(series[shown]!)}
          r={4}
          className="fill-accent stroke-panel"
          strokeWidth={2}
        />
      </svg>
    </figure>
  );
}
