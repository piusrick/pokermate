import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { freqsFor, gridClasses, type ChartAction, type RangeChart } from '@pokermate/trainer';

/** Fill colour per action; a mixed hand is drawn as bands in this order. */
const ACTION_COLOURS: Record<ChartAction, string> = {
  raise: '#c2410c',
  allIn: '#7c3aed',
  call: '#15803d',
  fold: '#e5e7eb',
};
const ORDER: ChartAction[] = ['raise', 'allIn', 'call', 'fold'];

function fill(freqs: Partial<Record<ChartAction, number>>): string {
  let at = 0;
  const stops: string[] = [];
  for (const a of ORDER) {
    const f = freqs[a] ?? 0;
    if (f <= 0) continue;
    const end = at + f * 100;
    stops.push(`${ACTION_COLOURS[a]} ${at}% ${end}%`);
    at = end;
  }
  return stops.length ? `linear-gradient(to right, ${stops.join(', ')})` : ACTION_COLOURS.fold;
}

/** Arrow keys move the focus around the grid's buttons. */
function moveFocus(e: KeyboardEvent<HTMLButtonElement>, hand: string) {
  const step = {
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
  }[e.key];
  if (!step) return;
  e.preventDefault();
  const grid = gridClasses();
  const r = grid.findIndex((x) => x.includes(hand));
  const c = grid[r]!.indexOf(hand);
  const next = grid[r + step[0]!]?.[c + step[1]!];
  if (next)
    e.currentTarget
      .closest('table')
      ?.querySelector<HTMLButtonElement>(`[data-hand="${next}"] button`)
      ?.focus();
}

/** The 13 x 13 starting-hand grid of a chart, with one hand highlighted. */
export function RangeGrid({
  chart,
  highlight,
  onPaint,
  onPick,
}: {
  chart: RangeChart;
  highlight?: string | undefined;
  /** Editing: called for each cell clicked or dragged over. */
  onPaint?: (hand: string) => void;
  /** Looking up: called for the cell clicked. */
  onPick?: (hand: string) => void;
}) {
  const { t } = useTranslation();
  const painting = useRef(false);
  useEffect(() => {
    const stop = () => (painting.current = false);
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);
  const describe = (hand: string) =>
    Object.entries(freqsFor(chart, hand))
      .filter(([, f]) => (f ?? 0) > 0)
      .map(([a, f]) => `${t(`drills.action.${a}`)} ${Math.round((f ?? 0) * 100)}%`)
      .join(', ');
  return (
    <figure data-testid="range-grid">
      <table className="w-full table-fixed border-separate border-spacing-px text-[10px] leading-none sm:text-xs">
        <caption className="sr-only">{chart.name}</caption>
        <tbody>
          {gridClasses().map((row) => (
            <tr key={row[0]}>
              {row.map((hand) => {
                const freqs = freqsFor(chart, hand);
                const light = (freqs.fold ?? 0) > 0.5;
                const mine = hand === highlight;
                return (
                  <td
                    key={hand}
                    title={`${hand}: ${describe(hand)}`}
                    aria-label={onPaint || onPick ? undefined : `${hand}: ${describe(hand)}`}
                    data-hand={hand}
                    data-highlight={mine || undefined}
                    className={`h-6 rounded-sm text-center font-medium sm:h-7 ${
                      light ? 'text-slate-900' : 'text-white'
                    } ${mine ? 'outline-3 outline-offset-1 outline-sky-500' : ''}`}
                    style={{ background: fill(freqs) }}
                  >
                    {onPaint ? (
                      <button
                        type="button"
                        className="block size-full cursor-crosshair touch-none select-none"
                        aria-label={`${hand}: ${describe(hand)}`}
                        onPointerDown={(e) => {
                          e.preventDefault();
                          painting.current = true;
                          onPaint(hand);
                        }}
                        onPointerEnter={() => painting.current && onPaint(hand)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onPaint(hand);
                            return;
                          }
                          moveFocus(e, hand);
                        }}
                      >
                        {hand}
                      </button>
                    ) : onPick ? (
                      // One stop for the Tab key; the arrow keys do the rest.
                      <button
                        type="button"
                        className="block size-full cursor-pointer"
                        aria-label={`${hand}: ${describe(hand)}`}
                        aria-pressed={mine}
                        tabIndex={hand === (highlight ?? 'AA') ? 0 : -1}
                        onClick={() => onPick(hand)}
                        onKeyDown={(e) => moveFocus(e, hand)}
                      >
                        {hand}
                      </button>
                    ) : (
                      hand
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
        {ORDER.map((a) => (
          <span key={a} className="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              className="inline-block size-3 rounded-sm ring-1 ring-line"
              style={{ background: ACTION_COLOURS[a] }}
            />
            {t(`drills.action.${a}`)}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
