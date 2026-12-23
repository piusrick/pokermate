import { useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../settings/store';
import { suitColour } from './Card';
import { HeroSeatContext } from './format';
import { useHandEntries, type HandEntry, type LogHand } from './handLines';

const CARD = /((?:10|[2-9AKQJ])[♠♥♦♣])/;

/** A log line with its cards drawn as small white cards. */
function LineText({ text }: { text: string }) {
  const four = useSettings((s) => s.fourColour);
  return text.split(CARD).map((part, i) =>
    CARD.test(part) ? (
      <span
        key={i}
        className={`inline-block rounded bg-white px-1 text-xs leading-5 font-bold ring-1 ring-slate-300 ${suitColour(part.slice(-1), four)}`}
      >
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** Bets and raises stand out, folds and checks stay quiet, and your own lines are bold. */
function lineStyle(e: HandEntry, hero: number): string {
  if (e.kind === 'street') return 'mt-2 border-t border-line pt-2 font-semibold text-ink';
  if (e.kind === 'result') return 'font-semibold text-accent-strong';
  const own = e.kind === 'action' && e.seat === hero ? 'font-semibold ' : '';
  if (e.type === 'bet' || e.type === 'raise' || e.type === 'allIn') return `${own}text-amber-700`;
  return own ? `${own}text-ink` : 'text-muted';
}

export function HandLog({ hand }: { hand: LogHand }) {
  const { t } = useTranslation();
  const hero = useContext(HeroSeatContext);
  const entries = useHandEntries(hand);
  const list = useRef<HTMLOListElement>(null);
  // Keep the newest line in view.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);
  return (
    // In the side panel it gives way when the window is low (down to 12 rem) and scrolls inside.
    <section
      aria-labelledby="hand-log-title"
      className="flex shrink! flex-col rounded-2xl xl:min-h-48 bg-panel/90 p-4 ring-1 ring-line"
    >
      <h2 id="hand-log-title" className="mb-2 text-sm font-semibold text-ink">
        {t('table.handLog')}
      </h2>
      <ol
        ref={list}
        tabIndex={0}
        aria-labelledby="hand-log-title"
        aria-live="polite"
        className="max-h-64 min-h-0 space-y-1 overflow-y-auto rounded-lg text-sm focus-visible:outline-3 focus-visible:outline-accent lg:max-h-[60vh]"
      >
        {entries.map((e, i) => (
          <li key={i} className={lineStyle(e, hero)}>
            <LineText text={e.text} />
          </li>
        ))}
      </ol>
    </section>
  );
}
