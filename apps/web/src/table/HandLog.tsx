import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { HandState } from '@pokermate/engine';
import { useHandLines } from './handLines';

export function HandLog({ hand }: { hand: HandState }) {
  const { t } = useTranslation();
  const lines = useHandLines(hand);
  const list = useRef<HTMLOListElement>(null);
  // Keep the newest line in view.
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length]);
  return (
    <section
      aria-labelledby="hand-log-title"
      className="rounded-2xl bg-panel/90 p-4 ring-1 ring-line"
    >
      <h2 id="hand-log-title" className="mb-2 text-sm font-semibold text-ink">
        {t('table.handLog')}
      </h2>
      <ol
        ref={list}
        tabIndex={0}
        aria-labelledby="hand-log-title"
        aria-live="polite"
        className="max-h-64 space-y-1 overflow-y-auto rounded-lg text-sm text-muted focus-visible:outline-3 focus-visible:outline-accent lg:max-h-[60vh]"
      >
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
    </section>
  );
}
