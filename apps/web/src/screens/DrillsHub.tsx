import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { drillDeps } from '../drills/deps';
import { formatWhen } from '../history/filters';
import {
  drillSummary,
  oddsSummary,
  preflopSummary,
  type DrillSummary,
  type OddsSummary,
} from '../drills/preflop';

/** Drills hub: one card per drill with accuracy and last played, and the Mistakes Only count. */
export function DrillsHub() {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<DrillSummary | null>(null);
  const [postflop, setPostflop] = useState<DrillSummary | null>(null);
  const [odds, setOdds] = useState<OddsSummary | null>(null);

  useEffect(() => {
    let live = true;
    preflopSummary(drillDeps.now().getTime())
      .then((s) => live && setSummary(s))
      .catch(() => undefined);
    drillSummary('postflop', drillDeps.now().getTime())
      .then((s) => live && setPostflop(s))
      .catch(() => undefined);
    oddsSummary()
      .then((s) => live && setOdds(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const date = (iso: string | null) => (iso ? formatWhen(iso).slice(0, 10) : t('drills.hub.never'));
  const last = date(summary?.lastPlayed ?? null);

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">{t('drills.title')}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-preflop"
        >
          <h2 className="text-lg font-semibold text-ink">{t('drills.preflop.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.preflop.body')}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted">{t('drills.stat.accuracy')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-accuracy">
              {summary?.accuracy == null ? '–' : `${summary.accuracy}%`}
            </dd>
            <dt className="text-muted">{t('drills.hub.answered')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-answered">
              {summary?.attempts ?? 0}
            </dd>
            <dt className="text-muted">{t('drills.hub.lastPlayed')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-last">
              {last}
            </dd>
          </dl>
          <Link
            to="/drills/preflop"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('drills.hub.open')}
          </Link>
        </div>
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-preflop-table"
        >
          <h2 className="text-lg font-semibold text-ink">{t('preflopTable.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('preflopTable.body')}</p>
          <Link
            to="/drills/preflop-table"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('preflopTable.open')}
          </Link>
        </div>
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-postflop"
        >
          <h2 className="text-lg font-semibold text-ink">{t('drills.postflop.title')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.postflop.body')}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted">{t('drills.stat.accuracy')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-postflop-accuracy">
              {postflop?.accuracy == null ? '–' : `${postflop.accuracy}%`}
            </dd>
            <dt className="text-muted">{t('drills.hub.answered')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-postflop-answered">
              {postflop?.attempts ?? 0}
            </dd>
            <dt className="text-muted">{t('drills.hub.lastPlayed')}</dt>
            <dd className="font-semibold text-ink">{date(postflop?.lastPlayed ?? null)}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Link
              to="/drills/postflop"
              className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
            >
              {t('drills.hub.openPostflop')}
            </Link>
            {(postflop?.due ?? 0) > 0 && (
              <Link
                to="/drills/postflop?mode=mistakes"
                data-testid="hub-postflop-due"
                className="inline-flex min-h-11 items-center font-medium text-accent-strong underline"
              >
                {t('home.postflopMistakes', { count: postflop!.due })}
              </Link>
            )}
          </div>
        </div>
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-mistakes"
        >
          <h2 className="text-lg font-semibold text-ink">{t('drills.modes.mistakes')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.hub.mistakesBody')}</p>
          <p className="mt-3 text-ink">
            <span className="text-3xl font-bold" data-testid="hub-due">
              {summary?.due ?? 0}
            </span>{' '}
            {t('drills.hub.dueNow', { count: summary?.due ?? 0 })}
          </p>
          <p className="text-sm text-muted" data-testid="hub-queued">
            {t('drills.hub.queued', { count: summary?.queued ?? 0 })}
          </p>
          {(summary?.due ?? 0) > 0 && (
            <Link
              to="/drills/preflop?mode=mistakes"
              className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
            >
              {t('drills.hub.reviewMistakes')}
            </Link>
          )}
        </div>
        <div className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line" data-testid="drill-card-odds">
          <h2 className="text-lg font-semibold text-ink">{t('drills.hub.odds')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.hub.oddsBody')}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <dt className="text-muted">{t('drills.stat.accuracy')}</dt>
            <dd className="font-semibold text-ink" data-testid="hub-odds-accuracy">
              {odds?.accuracy == null ? '–' : `${odds.accuracy}%`}
            </dd>
            <dt className="text-muted">{t('drills.hub.answered')}</dt>
            <dd className="font-semibold text-ink">{odds?.attempts ?? 0}</dd>
            <dt className="text-muted">{t('drills.hub.lastPlayed')}</dt>
            <dd className="font-semibold text-ink">{date(odds?.lastPlayed ?? null)}</dd>
          </dl>
          <Link
            to="/drills/odds"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('drills.hub.openOdds')}
          </Link>
        </div>
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-ranges"
        >
          <h2 className="text-lg font-semibold text-ink">{t('drills.hub.ranges')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.hub.rangesBody')}</p>
          <Link
            to="/drills/ranges"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('drills.hub.openRanges')}
          </Link>
        </div>
        <div
          className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line"
          data-testid="drill-card-equity"
        >
          <h2 className="text-lg font-semibold text-ink">{t('drills.hub.equity')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.hub.equityBody')}</p>
          <Link
            to="/equity"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('drills.hub.openEquity')}
          </Link>
        </div>
        <div className="rounded-2xl bg-panel/90 p-5 ring-1 ring-line" data-testid="drill-card-spot">
          <h2 className="text-lg font-semibold text-ink">{t('drills.hub.spot')}</h2>
          <p className="mt-1 text-sm text-muted">{t('drills.hub.spotBody')}</p>
          <Link
            to="/drills/spot"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-deep"
          >
            {t('drills.hub.openSpot')}
          </Link>
        </div>
      </div>
    </div>
  );
}
