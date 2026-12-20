import { useTranslation } from 'react-i18next';
import { chipsToBb } from '@pokermate/shared';
import { useGame } from '../game/store';
import { useFormatAmount } from './format';
import { pct } from '../game/heroStats';

/** Running result for this session, beside the table. Replays are not counted. */
export function SessionPanel({ bigBlind }: { bigBlind: number }) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const { hands, net, counts } = useGame((s) => s.sessionStats);
  const sign = net > 0 ? '+' : '';
  const tone = net > 0 ? 'text-emerald-700' : net < 0 ? 'text-red-700' : 'text-ink';
  const bbPer100 = hands === 0 ? 0 : Math.round((net / bigBlind / hands) * 1000) / 10;
  // [label key, percentage, chances shown in brackets (null for per-hand stats)]
  const stats: [string, number | null, number | null][] = [
    ['vpip', pct(counts.vpip, counts.hands), null],
    ['pfr', pct(counts.pfr, counts.hands), null],
    ['threeBet', pct(counts.threeBets, counts.threeBetChances), counts.threeBetChances],
    ['steal', pct(counts.steals, counts.stealChances), counts.stealChances],
    ['checkRaise', pct(counts.checkRaises, counts.checkRaiseChances), counts.checkRaiseChances],
  ];
  return (
    <section
      aria-labelledby="session-panel-title"
      className="rounded-2xl bg-white/90 p-4 ring-1 ring-line"
    >
      <h2 id="session-panel-title" className="text-sm font-semibold text-ink">
        {t('session.title')}
      </h2>
      <p className={`mt-1 text-2xl font-bold ${tone}`} data-testid="session-profit">
        {sign}
        {fmt(net)}
      </p>
      <dl className="mt-1 grid grid-cols-3 gap-2 text-xs text-muted">
        <div>
          <dt>{t('session.hands')}</dt>
          <dd className="text-sm font-semibold text-ink" data-testid="session-hands">
            {hands}
          </dd>
        </div>
        <div>
          <dt>{t('session.bb')}</dt>
          <dd className="text-sm font-semibold text-ink">
            {sign}
            {chipsToBb(net, bigBlind)}
          </dd>
        </div>
        <div>
          <dt>{t('session.bbPer100')}</dt>
          <dd className="text-sm font-semibold text-ink">
            {bbPer100 > 0 ? '+' : ''}
            {bbPer100}
          </dd>
        </div>
      </dl>
      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs text-muted">
        {stats.map(([key, value, chances]) => (
          <div key={key} title={t(`session.help.${key}`)}>
            <dt>{t(`session.${key}`)}</dt>
            <dd className="text-sm font-semibold text-ink" data-testid={`stat-${key}`}>
              {value === null ? '–' : `${value}%`}
              {chances !== null && <span className="ml-1 font-normal text-muted">({chances})</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
