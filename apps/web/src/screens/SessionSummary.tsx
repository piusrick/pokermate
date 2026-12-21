import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { handDifference } from '../coach/advice';
import { db } from '../db/database';
import { summarise, type SessionSummary as Summary, type StoredHand } from '../game/summary';

export function SessionSummary() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const [state, setState] = useState<{ summary: Summary; hands: StoredHand[] } | null | 'missing'>(
    null,
  );

  useEffect(() => {
    let live = true;
    void (async () => {
      const session = await db().sessions.get(id);
      if (!session) {
        if (live) setState('missing');
        return;
      }
      const hands = await db().hands.where('sessionId').equals(id).sortBy('startedAt');
      if (live) setState({ summary: summarise(hands), hands });
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (state === null) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;
  if (state === 'missing')
    return <p className="p-8 text-center text-ink">{t('summary.notFound')}</p>;

  const { summary, hands } = state;
  const signed = (v: number) => (v > 0 ? `+${v}` : String(v));
  const stats: [string, string, string][] = [
    ['hands', t('summary.hands'), String(summary.hands)],
    ['net', t('summary.net'), t('summary.bbValue', { bb: signed(summary.netBb) })],
    ['bbPer100', t('summary.bbPer100'), signed(summary.bbPer100)],
    ['vpip', t('summary.vpip'), t('summary.pct', { v: summary.vpip })],
    ['pfr', t('summary.pfr'), t('summary.pct', { v: summary.pfr })],
  ];
  const realOrder = hands.filter((h) => !h.isReplay).map((h) => h.id);
  // The hands where the hero's play differed most from the coach (up to five).
  const coachDiffs = hands
    .filter((h) => !h.isReplay)
    .map((h) => ({ id: h.id, ...handDifference(h) }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  return (
    <div className="mx-auto max-w-2xl p-6">
      <h1 className="text-2xl font-bold text-ink">{t('summary.title')}</h1>
      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {stats.map(([key, label, value]) => (
          <div key={key} className="rounded-2xl bg-panel p-4 ring-1 ring-line">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-2xl font-bold text-ink" data-testid={`summary-${key}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <section className="mt-6">
        <h2 className="font-semibold text-ink">{t('summary.flagged')}</h2>
        {summary.flagged.length === 0 ? (
          <p className="text-muted">{t('summary.flaggedNone')}</p>
        ) : (
          <>
            <ul className="mt-2 list-inside list-disc text-ink" data-testid="summary-flagged">
              {summary.flagged.map((hid) => (
                <li key={hid}>
                  <Link to={`/history/${hid}`} className="text-accent-strong underline">
                    {t('summary.handN', { n: realOrder.indexOf(hid) + 1 || '–' })}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm text-muted">{t('summary.flaggedHint')}</p>
          </>
        )}
      </section>
      <section className="mt-6">
        <h2 className="font-semibold text-ink">{t('summary.coachTitle')}</h2>
        {coachDiffs.length === 0 ? (
          <p className="text-muted">{t('summary.coachNone')}</p>
        ) : (
          <ul className="mt-2 list-inside list-disc text-ink" data-testid="summary-coach">
            {coachDiffs.map((d) => (
              <li key={d.id}>
                <Link to={`/history/${d.id}`} className="text-accent-strong underline">
                  {t('summary.handN', { n: realOrder.indexOf(d.id) + 1 || '–' })}
                </Link>{' '}
                <span className="text-muted">
                  {t('summary.coachDecisions', { count: d.decisions })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          to="/play"
          className="min-h-11 rounded-2xl bg-accent px-6 py-3 text-lg font-semibold text-white"
        >
          {t('summary.playAgain')}
        </Link>
        <Link
          to="/"
          className="min-h-11 rounded-2xl px-6 py-3 text-lg font-medium text-ink ring-1 ring-line"
        >
          {t('summary.home')}
        </Link>
      </div>
    </div>
  );
}
