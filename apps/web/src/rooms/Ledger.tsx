import { useTranslation } from 'react-i18next';
import { formatAmount } from '../table/format';
import type { AmountDisplay } from '../game/setup';

export interface LedgerRow {
  playerId: string;
  nickname: string;
  rebuys: number;
  /** Starting stack plus rebuys, in play-money chips. */
  chipsIn: number;
  stack: number;
  net: number;
  /** Net in big blinds as the server rounded it (end results only). */
  bb?: number;
}

function signed(text: string, n: number): string {
  return n > 0 ? `+${text}` : text;
}

/**
 * The room's chip count (owner's choice, docs/DECISIONS.md 22/12/2026): rebuys, chips in, stack
 * and net for each player, in play-money chips or big blinds. Never money, never "who owes whom".
 */
export function Ledger({
  rows,
  bigBlind,
  display,
  me,
  showBb = false,
  testId,
}: {
  rows: LedgerRow[];
  bigBlind: number;
  display: AmountDisplay;
  me: string | null;
  /** Add a net-in-big-blinds column from each row's `bb` (the end results). */
  showBb?: boolean;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  const fmt = (chips: number) => formatAmount(chips, bigBlind, display, lang);
  const cell = 'px-2 py-1.5 text-right tabular-nums';
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-ink" data-testid={testId}>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="px-2 py-1 text-left font-medium">
              {t('rooms.ledger.player')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('rooms.ledger.rebuys')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('rooms.ledger.chipsIn')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('rooms.ledger.stack')}
            </th>
            <th scope="col" className="px-2 py-1 text-right font-medium">
              {t('rooms.ledger.net')}
            </th>
            {showBb && (
              <th scope="col" className="px-2 py-1 text-right font-medium">
                {t('rooms.ledger.netBb')}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.playerId} className={r.playerId === me ? 'font-semibold' : ''}>
              <th scope="row" className="px-2 py-1.5 text-left font-[inherit]">
                {r.nickname}
              </th>
              <td className={cell} data-testid="ledger-rebuys">
                {r.rebuys}
              </td>
              <td className={cell}>{fmt(r.chipsIn)}</td>
              <td className={cell}>{fmt(r.stack)}</td>
              <td
                className={`${cell} ${r.net > 0 ? 'text-emerald-700' : r.net < 0 ? 'text-red-700' : ''}`}
                data-testid="ledger-net"
              >
                {signed(fmt(r.net), r.net)}
              </td>
              {showBb && (
                <td className={cell} data-testid="ledger-net-bb">
                  {signed((r.bb ?? 0).toFixed(1), r.bb ?? 0)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
