import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  myLeaks,
  validateLeakTypes,
  type MyLeak,
  type Rate,
  type ReviewedHand,
} from '@pokermate/stats';
import typesJson from '../../../../data/stats/leak-types.json';
import { useCoachSettings } from '../coach/settings';
import { db, type DrillAttempt } from '../db/database';
import { useRangePacks } from '../drills/packs';
import { useSpotText } from '../drills/useSpotText';
import type { StoredHand } from '../game/summary';
import { spotGroupOf, weakSpots, type WeakSpot } from './drillStats';
import { leakHands, reviewAll, reviewRunner } from './review';

const checked = validateLeakTypes(typesJson);

const button =
  'inline-flex min-h-11 items-center rounded-xl bg-accent px-4 font-semibold text-white';
const percent = (r: Rate) => Math.round((r.mistakes / r.chances) * 100);

function useBb() {
  const { t, i18n } = useTranslation();
  return (bb: number) =>
    t('stats.myLeaks.bb', {
      n: new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: bb < 10 ? 1 : 0,
      }).format(bb),
    });
}

function Leak({ leak, rank, trendHands }: { leak: MyLeak; rank: number; trendHands: number }) {
  const { t } = useTranslation();
  const bb = useBb();
  const { type, trend } = leak;
  // Under half a big blind, the count says more than the cost.
  const costs = leak.costBb !== null && leak.costBb >= 0.5;
  const list = (items: [string, number][]) =>
    items.map(([name, n]) => t('stats.myLeaks.nameCount', { name, n })).join(', ');
  const change = trend && percent(trend.recent) - percent(trend.before);
  return (
    <li className="py-4" data-testid={`leak-${type.id}`}>
      <h3 className="font-semibold text-ink">
        {rank}. {t(`stats.myLeaks.types.${type.id}.title`)}
      </h3>
      <p className="mt-1 text-ink" data-testid="leak-count">
        {t(costs ? 'stats.myLeaks.countCost' : 'stats.myLeaks.count', {
          mistakes: leak.mistakes,
          chances: leak.chances,
          cost: costs ? bb(leak.costBb!) : '',
        })}
      </p>
      <p className="mt-1 text-sm text-muted">{t(`stats.myLeaks.types.${type.id}.tip`)}</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted">{t('stats.myLeaks.street')}</dt>
        <dd className="text-ink">
          {list(leak.streets.map(([s, n]) => [t(`replayer.street.${s}`), n]))}
        </dd>
        <dt className="text-muted">{t('stats.positions')}</dt>
        <dd className="text-ink">
          {list(leak.positions.map(([p, n]) => [t(`positions.${p}`), n]))}
        </dd>
        <dt className="text-muted">{t('stats.myLeaks.trend', { n: trendHands })}</dt>
        <dd className="text-ink">
          {trend && change !== null
            ? t(`stats.myLeaks.${change <= -5 ? 'better' : change >= 5 ? 'worse' : 'same'}`, {
                before: percent(trend.before),
                now: percent(trend.recent),
              })
            : t('stats.myLeaks.noTrend')}
        </dd>
      </dl>
      <p className="mt-3 text-sm text-muted">{t('stats.myLeaks.worst')}</p>
      <ul className="mt-1 flex flex-wrap gap-2">
        {leak.worst.map((w, i) => (
          <li key={w.handId}>
            <Link
              to={`/history/${w.handId}?step=${w.index}`}
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-medium text-accent-strong ring-1 ring-line hover:bg-accent-soft"
            >
              {w.costBb !== null && w.costBb >= 0.05
                ? t('stats.myLeaks.handCost', { n: i + 1, cost: bb(w.costBb) })
                : t('stats.myLeaks.hand', { n: i + 1 })}
            </Link>
          </li>
        ))}
      </ul>
      <Link to={type.drill} className={`mt-3 ${button}`}>
        {t('stats.myLeaks.practise')}
      </Link>
    </li>
  );
}

function DrillSpots({ spots }: { spots: WeakSpot[] }) {
  const { t } = useTranslation();
  const spotText = useSpotText();
  const packs = useRangePacks((s) => s.packs);
  const nameOf = (s: WeakSpot) => {
    if (s.drill === 'postflop') return t(`drills.postflop.topics.${s.key}`);
    const chart = packs.flatMap((p) => p.charts).find((c) => c.id === s.key);
    return chart ? spotText(chart) : t('stats.drills.otherSpot');
  };
  const pathOf = (s: WeakSpot) =>
    s.drill === 'postflop'
      ? `/drills/postflop?topic=${s.key}`
      : `/drills/preflop?group=${spotGroupOf(s.key)}`;
  return (
    <div className="mt-2 border-t border-line pt-4" data-testid="weak-spots">
      <h3 className="font-semibold text-ink">{t('stats.myLeaks.drillTitle')}</h3>
      <ul className="mt-1 divide-y divide-line">
        {spots.map((s) => (
          <li
            key={`${s.drill}|${s.key}`}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0 text-sm text-ink">
              {t(`drills.${s.drill}.title`)}: {nameOf(s)}{' '}
              <span className="text-muted">
                {t('stats.myLeaks.drillWrong', { wrong: s.wrong, answered: s.answered })}
              </span>
            </span>
            <Link to={pathOf(s)} className={button}>
              {t('stats.myLeaks.practise')}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** With the answer on show, leaks look smaller than they are. */
function CoachNote({ hands }: { hands: readonly StoredHand[] }) {
  const { t } = useTranslation();
  const { mode, loaded, load, setMode } = useCoachSettings();
  const [switched, setSwitched] = useState(false);
  useEffect(() => {
    if (!loaded) void load();
  }, [loaded, load]);
  const modes = hands.flatMap((h) => Object.values(h.coachModes ?? {}));
  const shown = modes.filter((m) => m === 'always').length;
  if (switched)
    return (
      <p role="status" className="mt-3 text-sm text-ink">
        {t('stats.myLeaks.switched')}
      </p>
    );
  if (!loaded || (mode !== 'always' && shown === 0)) return null;
  return (
    <div className="mt-3 rounded-xl bg-accent-soft p-3 text-sm text-ink" data-testid="coach-note">
      {mode === 'always' && <p>{t('stats.myLeaks.coachShown')}</p>}
      {shown > 0 && (
        <p className={mode === 'always' ? 'mt-1' : ''}>
          {t('stats.myLeaks.shownCount', { shown, total: modes.length })}
        </p>
      )}
      {mode === 'always' && (
        <button
          type="button"
          className="mt-2 min-h-11 rounded-xl bg-panel px-4 font-medium text-accent-strong ring-1 ring-accent"
          onClick={() => {
            setSwitched(true);
            void setMode('review');
          }}
        >
          {t('stats.myLeaks.switch')}
        </button>
      )}
    </div>
  );
}

/** My leaks: the player's own repeated mistakes, found by comparing each decision with the coach. */
export function MyLeaks({ hands }: { hands: readonly StoredHand[] }) {
  const { t } = useTranslation();
  const mine = useMemo(() => leakHands(hands), [hands]);
  const [done, setDone] = useState<ReviewedHand[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempts, setAttempts] = useState<DrillAttempt[]>([]);

  useEffect(() => {
    let live = true;
    const runner = reviewRunner();
    void (async () => {
      try {
        const packs = useRangePacks.getState();
        if (!packs.loaded) await packs.load();
        const list = await db().drillAttempts.orderBy('at').toArray();
        if (!live) return;
        setAttempts(list);
        await reviewAll(mine, useRangePacks.getState().active, runner, (d) => {
          if (live) setDone(d);
          return live;
        });
      } catch {
        if (live) setFailed(true);
      }
      if (live) runner.stop();
    })();
    return () => {
      live = false;
      runner.stop();
    };
  }, [mine]);

  const rep = useMemo(() => (checked.ok && done ? myLeaks(done, checked.file) : null), [done]);
  const weak = useMemo(() => weakSpots(attempts), [attempts]);

  if (!checked.ok)
    return (
      <p role="alert" className="mt-4 text-red-700">
        {t('stats.myLeaks.badFile', { error: checked.error })}
      </p>
    );
  if (mine.length === 0 && weak.length === 0) return null;
  const file = checked.file;
  const finished = done !== null && done.length >= mine.length;
  const top = rep?.leaks.slice(0, file.top) ?? [];
  return (
    <section
      aria-labelledby="my-leaks-title"
      className="mt-4 rounded-2xl bg-panel/90 p-4 ring-1 ring-line"
      data-testid="my-leaks"
      data-finished={finished}
    >
      <h2 id="my-leaks-title" className="text-lg font-semibold text-ink">
        {t('stats.myLeaks.title')}
      </h2>
      <p className="mt-1 text-sm text-muted">{t('stats.myLeaks.intro')}</p>
      {failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t('stats.myLeaks.failed')}
        </p>
      )}
      {!finished && !failed && (
        <p role="status" className="mt-2 text-sm text-ink">
          {t('stats.myLeaks.checking', { n: done?.length ?? 0, total: mine.length })}
        </p>
      )}
      {rep && mine.length > 0 && (
        <p className="mt-2 text-sm text-ink" data-testid="leak-summary">
          {t('stats.myLeaks.summary', {
            hands: rep.hands,
            decisions: rep.decisions,
            mistakes: rep.mistakes,
          })}
        </p>
      )}
      {mine.length > 0 && <CoachNote hands={mine} />}
      {top.length > 0 ? (
        <ol className="mt-2 divide-y divide-line">
          {top.map((l, i) => (
            <Leak key={l.type.id} leak={l} rank={i + 1} trendHands={file.trendHands} />
          ))}
        </ol>
      ) : (
        finished && mine.length > 0 && <p className="mt-3 text-ink">{t('stats.myLeaks.none')}</p>
      )}
      {rep && finished && rep.waiting.length > 0 && (
        <details className="mt-2 border-t border-line pt-3 text-sm" data-testid="leaks-waiting">
          <summary className="cursor-pointer font-medium text-accent-strong">
            {t('stats.myLeaks.waitingTitle')}
          </summary>
          <ul className="mt-2 space-y-1">
            {rep.waiting.map((w) => (
              <li key={w.type.id} className="text-ink">
                {t(`stats.myLeaks.types.${w.type.id}.title`)}{' '}
                <span className="text-muted">{t('stats.myLeaks.needed', { count: w.needed })}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {weak.length > 0 && <DrillSpots spots={weak} />}
      <p className="mt-3 text-xs text-muted">{t('stats.myLeaks.note')}</p>
    </section>
  );
}
