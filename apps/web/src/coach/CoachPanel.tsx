import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Advice } from '@pokermate/coach';
import type { HandState } from '@pokermate/engine';
import type { HandMeta } from '../db/database';
import { HERO_SEAT } from '../game/setup';
import { useFormatAmount, useSeatName } from '../table/format';
import { decodeAdvice, difference, heroAdvice } from './advice';
import { COACH_MODES, useCoachSettings, type CoachMode } from './settings';

interface Props {
  hand: HandState;
  handMeta: HandMeta;
  botProfiles: Record<number, string>;
  /** Hint on request: has the hero asked for this decision's hint (button or H)? */
  revealed: boolean;
  onReveal: () => void;
}

/** Turns an advice's reason into a sentence in the player's language. */
function useReasonText() {
  const { t } = useTranslation();
  const name = useSeatName();
  return (a: Advice) => {
    const v = a.reason.values;
    const seat = typeof v.seat === 'number' ? v.seat : -1;
    return t(`coach.reason.${a.reason.key}`, {
      ...v,
      name: seat >= 0 ? name(seat) : '',
      style: v.style ? t(`bots.profiles.${v.style}`) : '',
      handName: v.hand ? t(`hands.${v.hand}`) : '',
      actionWord: t(`coach.actionWord.${v.action}`),
    });
  };
}

function Suggestion({ advice, bigBlind }: { advice: Advice; bigBlind: number }) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const name = useSeatName();
  const reason = useReasonText();
  const f = advice.why.facts;
  const chart = advice.why.chart;
  return (
    <div data-testid="coach-advice">
      <p className="text-xl font-bold text-accent-strong" data-testid="coach-suggestion">
        {t(`coach.suggest.${advice.action}`, {
          amount: advice.amount === null ? '' : fmt(advice.amount),
        })}
      </p>
      <p className="mt-1 text-sm text-ink" data-testid="coach-reason">
        {reason(advice)}
      </p>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer font-medium text-accent-strong">
          {t('coach.why')}
        </summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-muted">
          {chart && (
            <>
              <dt>{t('coach.facts.chart')}</dt>
              <dd className="text-ink">
                {chart.name} · {chart.hand}
              </dd>
              <dt>{t('coach.facts.frequencies')}</dt>
              <dd className="text-ink">
                {Object.entries(chart.freqs)
                  .map(([a, x]) => `${t(`coach.actionWord.${a}`)} ${Math.round((x ?? 0) * 100)}%`)
                  .join(' · ')}
              </dd>
            </>
          )}
          {advice.why.handTop !== undefined && (
            <>
              <dt>{t('coach.facts.handTop')}</dt>
              <dd className="text-ink">{t('coach.facts.topPct', { pct: advice.why.handTop })}</dd>
            </>
          )}
          {f && (
            <>
              <dt>{t('coach.facts.hand')}</dt>
              <dd className="text-ink">{t(`hands.${f.category}`)}</dd>
              <dt>{t('coach.facts.draws')}</dt>
              <dd className="text-ink">
                {[
                  f.flushDraw ? t('coach.facts.flushDraw') : null,
                  f.straightDraw ? t(`coach.facts.${f.straightDraw}`) : null,
                ]
                  .filter(Boolean)
                  .join(', ') || t('coach.facts.none')}
                {' · '}
                {t('coach.facts.outsN', { n: f.outs })}
              </dd>
              <dt>{t('coach.facts.potOdds')}</dt>
              <dd className="text-ink">
                {f.potOdds === null ? '–' : `${Math.round(f.potOdds * 100)}%`}
              </dd>
              <dt>{t('coach.facts.equity')}</dt>
              <dd className="text-ink">
                {Math.round(f.equity * 100)}% ({t('coach.facts.trials', { n: f.trials })})
              </dd>
              <dt>{t('coach.facts.spr')}</dt>
              <dd className="text-ink">{Number.isFinite(f.spr) ? f.spr.toFixed(1) : '–'}</dd>
            </>
          )}
          <dt>{t('coach.facts.rule')}</dt>
          <dd className="text-ink">{t(`coach.ruleName.${advice.why.ruleId}`)}</dd>
        </dl>
        {advice.why.reads.length > 0 && (
          <>
            <p className="mt-2 font-medium text-ink">{t('coach.facts.reads')}</p>
            <ul className="mt-1 space-y-0.5 text-muted">
              {advice.why.reads.map((r) => (
                <li key={r.seat}>
                  {t('coach.facts.read', {
                    name: name(r.seat),
                    style: t(`bots.profiles.${r.style}`),
                    what: t(`coach.preflop.${r.preflop}`),
                    pct: r.widthPct,
                  })}
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </div>
  );
}

/** The hero's last decision this hand compared with what the coach suggested. */
function Review({ hand, handMeta }: { hand: HandState; handMeta: HandMeta }) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const last = [...hand.actions].reverse().find((a) => a.seat === HERO_SEAT);
  const advised = last ? handMeta.coachAdvice?.[last.seq] : undefined;
  if (!last || !advised) return <p className="text-sm text-muted">{t('coach.reviewWaiting')}</p>;
  const a = decodeAdvice(advised);
  const matched = difference(advised, last.action) === 0;
  return (
    <div data-testid="coach-review">
      <p className={`font-semibold ${matched ? 'text-emerald-700' : 'text-amber-700'}`}>
        {matched ? t('coach.reviewMatched') : t('coach.reviewDiffered')}
      </p>
      <p className="mt-1 text-sm text-ink">
        {t('coach.reviewSuggested', {
          suggestion: t(`coach.suggest.${a.action}`, {
            amount: a.amount === null ? '' : fmt(a.amount),
          }),
        })}
      </p>
    </div>
  );
}

/** The virtual coach beside the table (docs/SPEC.md F10). Reference only. */
export function CoachPanel({ hand, handMeta, botProfiles, revealed, onReveal }: Props) {
  const { t } = useTranslation();
  const mode = useCoachSettings((s) => s.mode);
  const setMode = useCoachSettings((s) => s.setMode);
  const heroTurn = hand.status === 'betting' && hand.toAct === HERO_SEAT;
  const advice = useMemo(
    () => (heroTurn && mode !== 'off' ? heroAdvice(hand, botProfiles) : null),
    [hand, botProfiles, heroTurn, mode],
  );

  let body: ReactNode;
  if (mode === 'off') body = <p className="text-sm text-muted">{t('coach.offNote')}</p>;
  else if (mode === 'review') {
    body = heroTurn ? (
      <p className="text-sm text-muted">{t('coach.reviewAfter')}</p>
    ) : (
      <Review hand={hand} handMeta={handMeta} />
    );
  } else if (!advice) body = <p className="text-sm text-muted">{t('coach.waiting')}</p>;
  else if (mode === 'onRequest' && !revealed)
    body = (
      <button
        type="button"
        aria-keyshortcuts="H"
        className="min-h-11 rounded-xl px-4 font-medium text-accent-strong ring-1 ring-accent hover:bg-accent-soft"
        onClick={onReveal}
      >
        {t('coach.showHint')}
      </button>
    );
  else body = <Suggestion advice={advice} bigBlind={hand.bigBlind} />;

  return (
    <section
      aria-labelledby="coach-title"
      data-testid="coach-panel"
      className="rounded-2xl bg-white/90 p-4 ring-1 ring-line"
    >
      <div className="mb-2 flex items-center gap-2">
        <h2 id="coach-title" className="text-sm font-semibold text-ink">
          {t('coach.title')}
        </h2>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          {t('coach.referenceOnly')}
        </span>
        <select
          aria-label={t('coach.mode')}
          className="ml-auto rounded-lg border border-line bg-white px-1 py-0.5 text-xs text-ink"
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
      {body}
    </section>
  );
}
