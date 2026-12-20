import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { drillDeps } from '../drills/deps';
import { formatWhen } from '../history/filters';
import { preflopSummary, type DrillSummary } from '../drills/preflop';

function Soon({ title, body }: { title: string; body: string }) {
  const { t } = useTranslation();
  return (
    <div className="rounded-2xl bg-white/60 p-5 ring-1 ring-line">
      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">
          {t('comingSoon.title')}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  );
}

/** Drills hub: one card per drill with accuracy and last played, and the Mistakes Only count. */
export function DrillsHub() {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<DrillSummary | null>(null);

  useEffect(() => {
    let live = true;
    preflopSummary(drillDeps.now().getTime())
      .then((s) => live && setSummary(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const last = summary?.lastPlayed
    ? formatWhen(summary.lastPlayed).slice(0, 10)
    : t('drills.hub.never');

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">{t('drills.title')}</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <div
          className="rounded-2xl bg-white/90 p-5 ring-1 ring-line"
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
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-strong"
          >
            {t('drills.hub.open')}
          </Link>
        </div>
        <div
          className="rounded-2xl bg-white/90 p-5 ring-1 ring-line"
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
              className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-white hover:bg-accent-strong"
            >
              {t('drills.hub.reviewMistakes')}
            </Link>
          )}
        </div>
        <Soon title={t('drills.hub.odds')} body={t('drills.hub.oddsBody')} />
        <Soon title={t('drills.hub.ranges')} body={t('drills.hub.rangesBody')} />
      </div>
    </div>
  );
}
