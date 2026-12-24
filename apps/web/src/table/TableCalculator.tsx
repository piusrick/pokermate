import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { playerView, type HandState } from '@pokermate/engine';
import { drillDeps } from '../drills/deps';
import { EquityPanel } from '../drills/EquityPanel';
import { calcRunner, type CalcProgress } from '../drills/equityCalc';
import { HERO_SEAT } from '../game/setup';
import { useGame } from '../game/store';
import { Card } from './Card';
import { useSeatName } from './format';
import { calcRequest, handCalc, MAX_OPPONENTS, neededToCall } from './handCalc';

const TRIALS = 20_000;

/**
 * The equity calculator as a small window beside a hand in progress. It covers neither the table
 * nor the action buttons, can be dragged by its title, and follows the hand by itself.
 */
export function TableCalculator({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const hand = useGame((s) => s.hand);
  const styles = useGame((s) => s.session?.botProfiles);
  const [manual, setManual] = useState(false);
  // Where there is no free side panel to sit on, start as a short strip clear of the table.
  const [details, setDetails] = useState(
    () =>
      typeof window.matchMedia !== 'function' || window.matchMedia('(min-width: 1280px)').matches,
  );
  const { box, style, dragProps } = useDrag();
  const heroCards = hand?.players.find((p) => p.seat === HERO_SEAT)?.hole.join(' ') ?? '';

  return createPortal(
    <section
      ref={box}
      role="dialog"
      aria-labelledby="table-calc-title"
      data-testid="table-calculator"
      style={style}
      // Typing here must not reach the table's shortcuts (Enter would confirm a raise).
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'Escape' || e.target instanceof HTMLInputElement) e.stopPropagation();
      }}
      className={`fixed bottom-1 left-1 z-20 flex max-h-[min(28rem,70dvh)] flex-col rounded-2xl bg-surface text-ink shadow-xl ring-1 ring-line xl:right-4 xl:bottom-4 xl:left-auto phone:inset-x-2 phone:bottom-[calc(8.6rem+env(safe-area-inset-bottom))] phone:max-h-[40dvh] phone:w-auto short:right-2 short:bottom-2 short:left-auto short:max-h-[45dvh] short:w-60 ${manual ? 'w-[26rem]' : 'w-50 xl:w-72'}`}
    >
      <div
        {...dragProps}
        className="flex cursor-move touch-none items-center gap-1 border-b border-line py-1 pr-1 pl-3 select-none"
      >
        <h2 id="table-calc-title" className="min-w-0 flex-1 truncate text-sm font-bold">
          {t('nav.equityShort')}
        </h2>
        <button
          type="button"
          className="min-h-11 rounded-xl px-2 text-sm font-medium text-accent-strong hover:bg-accent-soft"
          onClick={() => setManual(!manual)}
        >
          {t(manual ? 'tableCalc.followHand' : 'tableCalc.byHand')}
        </button>
        <button
          type="button"
          aria-label={t('equity.close')}
          className="min-h-11 min-w-11 rounded-xl text-lg hover:bg-accent-soft"
          onClick={onClose}
        >
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <div className="overflow-y-auto p-3">
        {manual ? (
          <EquityPanel start={{ player: heroCards, board: hand?.board.join(' ') ?? '' }} />
        ) : hand && styles ? (
          <LiveEquity
            key={hand.seed}
            hand={hand}
            styles={styles}
            details={details}
            setDetails={setDetails}
          />
        ) : (
          <p className="text-sm text-muted">{t('tableCalc.waiting')}</p>
        )}
      </div>
    </section>,
    document.body,
  );
}

const percent = (x: number) => `${(x * 100).toFixed(1)}%`;

/** The player's chance to win right now, worked out again after every action and board card. */
function LiveEquity({
  hand,
  styles,
  details,
  setDetails,
}: {
  hand: HandState;
  styles: Record<number, string>;
  details: boolean;
  setDetails: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const name = useSeatName();
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [result, setResult] = useState<{ job: string; progress: CalcProgress } | null>(null);
  const view = useMemo(() => playerView(hand, HERO_SEAT), [hand]);
  const calc = useMemo(() => handCalc(view, styles), [view, styles]);

  const counted = calc
    ? calc.opponents
        .map((o) => o.seat)
        .filter((s) => picked[s] ?? calc.defaults.includes(s))
        .slice(0, MAX_OPPONENTS)
    : [];
  const seats = counted.join(',');
  const job = `${hand.actions.length}:${view.board.join('')}:${seats}`;

  useEffect(() => {
    if (!calc || !seats) return;
    const runner = calcRunner();
    runner.start(
      {
        request: calcRequest(calc, seats.split(',').map(Number), view.board),
        trials: TRIALS,
        seed: drillDeps.id().replace(/-/g, '').padEnd(32, '0').slice(0, 32),
      },
      (m) => {
        if (m.kind === 'progress') setResult({ job, progress: m.progress });
      },
    );
    return () => runner.cancel();
  }, [calc, seats, view.board, job]);

  if (!calc) return <p className="text-sm text-muted">{t('tableCalc.waiting')}</p>;
  const equity = result?.job === job ? result.progress.equity : null;
  const needed = neededToCall(view);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex gap-0.5">
          {calc.hero.map((c) => (
            <Card key={c} card={c} size="xs" />
          ))}
        </span>
        <span className="flex gap-0.5">
          {view.board.map((c) => (
            <Card key={c} card={c} size="xs" />
          ))}
        </span>
        <p
          title={t('tableCalc.youWin')}
          className="text-2xl font-bold text-accent-strong"
          data-testid="table-equity"
        >
          <span className="text-sm font-semibold text-ink">{t('table.you')} </span>
          {equity ? percent(equity[0]!) : '…'}
        </p>
        {needed !== null && (
          <p className="text-muted" data-testid="table-needed">
            {t('tableCalc.needed', { pct: percent(needed) })}
          </p>
        )}
      </div>
      <details open={details} onToggle={(e) => setDetails(e.currentTarget.open)}>
        <summary className="min-h-6 cursor-pointer truncate font-semibold">
          {t('tableCalc.against', { names: counted.map(name).join(', ') || '–' })}
        </summary>
        <ul>
          {calc.opponents.map((o) => {
            const at = counted.indexOf(o.seat);
            return (
              <li key={o.seat}>
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={at >= 0}
                    disabled={at < 0 && counted.length >= MAX_OPPONENTS}
                    onChange={(e) => setPicked({ ...picked, [o.seat]: e.target.checked })}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{name(o.seat)}</span>
                    <span className="block text-xs text-muted">
                      {t('tableCalc.likely', { pct: Math.max(0.1, o.width * 100).toFixed(1) })}
                    </span>
                  </span>
                  <span className="font-semibold">
                    {at >= 0 && equity ? percent(equity[at + 1]!) : ''}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-muted">{t('tableCalc.note')}</p>
      </details>
    </div>
  );
}

/** Move the window by its title bar, keeping all of it on the screen. */
function useDrag() {
  const box = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const from = useRef<{ x: number; y: number; rect: DOMRect; offset: typeof offset } | null>(null);
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
  const stop = () => {
    from.current = null;
  };
  return {
    box,
    style: { transform: `translate(${offset.x}px, ${offset.y}px)` },
    dragProps: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if ((e.target as HTMLElement).closest('button') || !box.current) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        from.current = {
          x: e.clientX,
          y: e.clientY,
          rect: box.current.getBoundingClientRect(),
          offset,
        };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const f = from.current;
        if (!f) return;
        const dx = clamp(e.clientX - f.x, -f.rect.left, window.innerWidth - f.rect.right);
        const dy = clamp(e.clientY - f.y, -f.rect.top, window.innerHeight - f.rect.bottom);
        setOffset({ x: f.offset.x + dx, y: f.offset.y + dy });
      },
      onPointerUp: stop,
      onPointerCancel: stop,
    },
  };
}
