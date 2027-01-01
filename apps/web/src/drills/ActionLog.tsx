import { useTranslation } from 'react-i18next';
import type { Card } from '@pokermate/shared';
import type { HandState } from '@pokermate/engine';
import { useHandEntries, type HandEntry } from '../table/handLines';
import { Card as PlayingCard } from '../table/Card';
import { BOARD_AT, STAGES } from './spot';

/** The action so far, stage by stage (Spot analyser and postflop trainer). */
export function ActionLog({ hand, knownBoard }: { hand: HandState; knownBoard: readonly Card[] }) {
  const { t } = useTranslation();
  // Only what the user entered: the other players' cards are unknown here, so the engine's
  // made-up run-out, showdown and winner are left out.
  const entries = useHandEntries({
    ...hand,
    board: hand.board.slice(0, knownBoard.length),
    result: null,
  });
  const stages = STAGES.filter((s) => entries.some((e) => e.street === s));
  return (
    <div
      role="group"
      aria-label={t('spot.actionSoFar')}
      className="mt-3 space-y-3 text-sm text-ink"
      data-testid="spot-log"
    >
      {stages.map((s) => (
        <section key={s} data-testid={`log-${s}`}>
          <div className="flex items-center gap-2 border-b border-line pb-1">
            <h3 className="font-semibold text-accent-strong">{t(`spot.stages.${s}`)}</h3>
            <span className="flex gap-0.5">
              {hand.board.slice(s === 'flop' ? 0 : BOARD_AT[s] - 1, BOARD_AT[s]).map((c) => (
                <PlayingCard key={c} card={c} size="xs" />
              ))}
            </span>
          </div>
          <ol className="mt-1 space-y-1">
            {entries
              .filter((e) => e.street === s && e.kind !== 'street')
              .map((e, i) => (
                <li key={i} className={LINE_STYLE[lineTone(e)]}>
                  {e.text}
                </li>
              ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

const LINE_STYLE = {
  quiet: 'px-2 text-muted',
  call: 'rounded-lg bg-accent-soft px-2 py-1 font-semibold text-ink',
  raise: 'rounded-lg bg-amber-100 px-2 py-1 font-semibold text-amber-900',
} as const;

function lineTone(e: HandEntry): keyof typeof LINE_STYLE {
  if (e.type === 'bet' || e.type === 'raise' || e.type === 'allIn') return 'raise';
  return e.type === 'call' || e.type === 'check' ? 'call' : 'quiet';
}
