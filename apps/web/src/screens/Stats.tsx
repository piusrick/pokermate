import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { Position } from '@pokermate/shared';
import {
  cumulative,
  EMPTY_TOTALS,
  luckLine,
  report,
  statLine,
  type StatLine,
} from '@pokermate/stats';
import { db, type SessionRecord } from '../db/database';
import { notRoomHands } from '../rooms/history';
import type { StoredHand } from '../game/summary';
import { formatResult } from '../history/filters';
import { toPlayerHands } from '../stats/hands';
import { WinningsChart } from '../stats/WinningsChart';
import { DrillAccuracy } from '../stats/DrillAccuracy';
import { LeakFinder } from '../stats/LeakFinder';
import { MyLeaks } from '../stats/MyLeaks';

const POSITION_ORDER: Position[] = [
  'UTG',
  'UTG+1',
  'UTG+2',
  'MP',
  'LJ',
  'HJ',
  'CO',
  'BTN',
  'SB',
  'BB',
];

type Scope = 'session' | 'all';

const PCT_STATS = [
  'vpip',
  'pfr',
  'threeBet',
  'foldToThreeBet',
  'cbet',
  'foldToCbet',
  'steal',
  'checkRaise',
  'wentToShowdown',
  'wonAtShowdown',
] as const;

export function Stats() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  const [data, setData] = useState<{ hands: StoredHand[]; latest: SessionRecord | null } | null>(
    null,
  );
  const [scope, setScope] = useState<Scope>('session');
  const [includePractice, setIncludePractice] = useState(false);
  const [position, setPosition] = useState<Position | 'all'>('all');

  useEffect(() => {
    let live = true;
    void (async () => {
      // Training stats count bot games only; private-room hands stay in History.
      const hands = notRoomHands(await db().hands.orderBy('startedAt').toArray());
      const latest = (await db().sessions.orderBy('startedAt').last()) ?? null;
      if (live) setData({ hands, latest });
    })();
    return () => {
      live = false;
    };
  }, []);

  const inScope = useMemo(() => {
    if (!data) return [];
    const list =
      scope === 'session' && data.latest
        ? data.hands.filter((h) => h.sessionId === data.latest!.id)
        : data.hands;
    return toPlayerHands(list);
  }, [data, scope]);
  const rep = useMemo(() => report(inScope, includePractice), [inScope, includePractice]);
  const counted = useMemo(
    () => (includePractice ? inScope.map((h) => ({ ...h, practice: false })) : inScope),
    [inScope, includePractice],
  );
  const chart = useMemo(() => cumulative(counted), [counted]);
  const luck = useMemo(() => luckLine(counted).map((p) => p.adjusted), [counted]);

  if (data === null) return <p className="p-8 text-center text-muted">{t('table.loading')}</p>;

  const line: StatLine = statLine(
    position === 'all' ? rep.all : (rep.byPosition[position] ?? EMPTY_TOTALS),
  );
  const bigBlind = data.hands.at(-1)?.bigBlind ?? 300;
  const tabs: (Position | 'all')[] = [
    'all',
    ...POSITION_ORDER.filter((p) => rep.byPosition[p] !== undefined),
  ];
  const tab = (active: boolean) =>
    `min-h-11 rounded-xl px-4 font-medium ${active ? 'bg-accent text-white' : 'text-ink ring-1 ring-line hover:bg-accent-soft'}`;
  const pctText = (v: number | null) => (v === null ? '–' : `${v}%`);
  const sign = (v: number) => (v > 0 ? '+' : '');

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <h1 className="text-2xl font-bold text-ink">{t('stats.title')}</h1>
      <MyLeaks hands={data.hands} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t('stats.scope')} className="flex gap-2">
          {(['session', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={scope === s}
              className={tab(scope === s)}
              onClick={() => setScope(s)}
            >
              {t(`stats.scopes.${s}`)}
            </button>
          ))}
        </div>
        <label className="ml-auto flex min-h-11 items-center gap-2 text-ink">
          <input
            type="checkbox"
            className="size-5"
            checked={includePractice}
            onChange={(e) => setIncludePractice(e.target.checked)}
          />
          {t('stats.includePractice')}
        </label>
      </div>

      {inScope.length === 0 ? (
        <div className="mt-6 rounded-2xl bg-panel/90 p-8 text-center ring-1 ring-line">
          <p className="text-ink">{t('stats.empty')}</p>
          <Link
            to="/play"
            className="mt-4 inline-block rounded-xl bg-accent px-5 py-3 font-semibold text-white"
          >
            {t('nav.play')}
          </Link>
        </div>
      ) : (
        <>
          <div
            role="tablist"
            aria-label={t('stats.positions')}
            className="mt-4 flex flex-wrap gap-2"
          >
            {tabs.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={position === p}
                className={tab(position === p)}
                onClick={() => setPosition(p)}
              >
                {p === 'all' ? t('stats.allPositions') : p}
              </button>
            ))}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label={t('stats.hands')} value={String(line.hands)} id="hands" />
            <Tile label={t('stats.net')} value={formatResult(line.net, bigBlind, lang)} id="net" />
            <Tile
              label={t('stats.bbPer100')}
              value={line.bbPer100 === null ? '–' : `${sign(line.bbPer100)}${line.bbPer100}`}
              id="bbPer100"
            />
            <Tile
              label={t('stats.aggression')}
              value={line.aggression === null ? '–' : String(line.aggression)}
              id="aggression"
              help={t('stats.help.aggression')}
            />
            {PCT_STATS.map((key) => (
              <Tile
                key={key}
                label={t(`stats.${key}`)}
                value={pctText(line[key])}
                id={key}
                help={t(`stats.help.${key}`)}
              />
            ))}
          </dl>

          <section className="mt-6 rounded-2xl bg-panel/90 p-4 ring-1 ring-line">
            <h2 className="font-semibold text-ink">{t('stats.chartTitle')}</h2>
            <WinningsChart points={chart} adjusted={luck} />
            <p className="mt-2 text-xs text-muted">{t('stats.luckHint')}</p>
          </section>
          <p className="mt-3 text-sm text-muted">
            {includePractice ? t('stats.practiceIncluded') : t('stats.practiceExcluded')}
          </p>
          <LeakFinder report={rep} />
        </>
      )}
      <DrillAccuracy />
    </div>
  );
}

function Tile({
  label,
  value,
  id,
  help,
}: {
  label: string;
  value: string;
  id: string;
  help?: string;
}) {
  return (
    <div className="rounded-2xl bg-panel p-4 ring-1 ring-line" title={help}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-xl font-bold text-ink" data-testid={`stats-${id}`}>
        {value}
      </dd>
    </div>
  );
}
