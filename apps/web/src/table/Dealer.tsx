import { useTranslation } from 'react-i18next';

/** Dealer Lin: a friendly illustrated dealer, drawn inline (no image files). Decorative. */
function DealerPortrait() {
  return (
    <svg viewBox="0 0 80 80" width="72" height="72" aria-hidden="true" focusable="false">
      <circle cx="40" cy="40" r="39" className="fill-accent-soft" />
      {/* hair, back */}
      <path d="M17 40c0-16 10-26 23-26s23 10 23 26v14H17z" fill="#1f1b24" />
      {/* shoulders: white shirt, black vest, red bow tie */}
      <path d="M12 80c2-13 13-20 28-20s26 7 28 20z" fill="#fff" />
      <path d="M12 80c2-12 10-18 20-19l8 19zM68 80c-2-12-10-18-20-19l-8 19z" fill="#23262f" />
      <path d="M34 61l6 4 6-4-1 7-5-3-5 3z" fill="#d23c3c" />
      {/* neck and face */}
      <rect x="35" y="50" width="10" height="11" rx="4" fill="#f2cfae" />
      <ellipse cx="40" cy="39" rx="15" ry="17" fill="#f6d8bb" />
      {/* fringe and side hair */}
      <path d="M24 36c1-11 8-17 16-17s15 6 16 17c-5-5-10-7-16-7s-11 2-16 7z" fill="#1f1b24" />
      <path
        d="M24 34c-2 8-1 16 2 21l3-1c-2-6-2-13-1-19zM56 34c2 8 1 16-2 21l-3-1c2-6 2-13 1-19z"
        fill="#1f1b24"
      />
      {/* eyes, cheeks, smile */}
      <path
        d="M32 40q2.5-2.5 5 0M43 40q2.5-2.5 5 0"
        stroke="#1f1b24"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
      />
      <circle cx="31" cy="45" r="2.4" fill="#f4a7a0" opacity="0.6" />
      <circle cx="49" cy="45" r="2.4" fill="#f4a7a0" opacity="0.6" />
      <path
        d="M36 48q4 3.5 8 0"
        stroke="#b5524a"
        strokeWidth="1.8"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Dealer({ line }: { line: string }) {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('dealer.title')}
      className="flex items-start gap-3 rounded-2xl bg-white/90 p-3 ring-1 ring-line"
    >
      <DealerPortrait />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-muted">{t('dealer.label')}</p>
        <p
          key={line}
          role="status"
          data-testid="dealer-line"
          className="animate-pop mt-1 rounded-xl rounded-tl-none bg-accent-soft px-3 py-2 text-sm text-ink"
        >
          {line}
        </p>
      </div>
    </section>
  );
}
