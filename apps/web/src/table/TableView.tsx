import { useTranslation } from 'react-i18next';
import { positions, type PlayerView } from '@pokermate/engine';
import { getProfile } from '@pokermate/bots';
import { Card } from './Card';
import { Seat } from './Seat';
import { useContext } from 'react';
import { HeroSeatContext, seatPosition, useFormatAmount } from './format';
import { useCompact } from './useCompact';

interface Props {
  view: PlayerView;
  tableSize: number;
  botProfiles: Record<number, string>;
  thinking: boolean;
  /** A bot's remark to show in a speech bubble. */
  remark?: { seat: number; text: string } | null;
}

export function TableView({ view, tableSize, botProfiles, thinking, remark = null }: Props) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(view.bigBlind);
  const hero = useContext(HeroSeatContext);
  const compact = useCompact();
  // Phones: a taller oval when upright, a wider one that fits the screen height when sideways.
  const shape =
    compact === 'portrait'
      ? {
          // Nine or ten seats need a taller oval so the seats down each side do not touch.
          box: `relative mx-auto my-2 w-full ${tableSize >= 9 ? 'aspect-[2/3]' : 'aspect-[4/5]'}`,
          felt: 'absolute inset-x-[10%] inset-y-[8%] rounded-[50%] border-[6px]',
          seat: { x: tableSize >= 9 ? 40 : 37, y: 41 },
          bet: { x: 22, y: 26 },
          heroGap: (40 * Math.PI) / 180,
        }
      : compact === 'landscape'
        ? {
            box: 'relative mx-auto mt-1 mb-6 aspect-[16/10] w-full min-w-0 flex-1 max-w-[calc((100dvh-4.5rem)*1.6)]',
            felt: 'absolute inset-x-[12%] inset-y-[10%] rounded-[50%] border-[6px]',
            seat: { x: 42, y: 37 },
            bet: { x: 27, y: 23 },
            heroGap: 0,
          }
        : {
            box: 'relative mx-auto my-12 aspect-[16/10] w-full max-w-4xl',
            felt: 'absolute inset-[9%] rounded-[50%] border-[10px]',
            seat: undefined,
            bet: { x: 27, y: 22 },
            heroGap: 0,
          };
  const posOf = positions(view);
  const streetBets = view.players.reduce((a, p) => a + p.committed, 0);
  // After the hand, show what was actually won (uncalled chips go back, so they are not in the pot).
  const middlePot = view.result
    ? view.result.pots.reduce((a, p) => a + p.amount, 0)
    : view.pot - streetBets;
  return (
    <div className={shape.box} data-testid="table" data-compact={compact ?? undefined}>
      <div
        className={`${shape.felt} border-amber-900/70 bg-[radial-gradient(ellipse_at_center,oklch(0.62_0.11_160),oklch(0.48_0.1_165))] shadow-inner`}
      />
      <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
        <div className="flex gap-1" data-testid="board">
          {view.board.map((c, i) => (
            <Card key={c} card={c} size={compact ? 'sm' : 'lg'} deal delayMs={i < 3 ? i * 50 : 0} />
          ))}
        </div>
        {middlePot > 0 && (
          <div
            className="rounded-full bg-black/30 px-3 py-1 text-sm font-semibold text-white"
            data-testid="pot"
          >
            {t('table.pot', { amount: fmt(middlePot) })}
          </div>
        )}
      </div>
      {view.players.map((seatView) => {
        // After the hand, show stacks with the pot paid out, and what each winner took.
        const final = view.result?.finalStacks[seatView.seat];
        const p = final === undefined ? seatView : { ...seatView, stack: final };
        const won = view.result
          ? view.result.pots.reduce(
              (a, pot) =>
                a +
                (pot.winners.includes(p.seat) ? Math.floor(pot.amount / pot.winners.length) : 0),
              0,
            )
          : 0;
        const pos = seatPosition(p.seat, tableSize, shape.seat, hero, shape.heroGap);
        const betPos = seatPosition(p.seat, tableSize, shape.bet, hero, shape.heroGap);
        const profileId = botProfiles[p.seat];
        return (
          <div key={p.seat}>
            <div
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
            >
              <Seat
                player={p}
                bigBlind={view.bigBlind}
                isButton={view.buttonSeat === p.seat}
                position={posOf[p.seat]}
                isTurn={view.status === 'betting' && view.toAct === p.seat}
                isHero={p.seat === hero}
                profileKey={profileId ? getProfile(profileId).nameKey : undefined}
                inHand={view.status === 'betting'}
                thinking={thinking && view.toAct === p.seat}
                won={won}
                remark={remark?.seat === p.seat ? remark.text : undefined}
                compact={compact !== null}
              />
            </div>
            {p.committed > 0 && view.status === 'betting' && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-panel/90 px-2 py-0.5 text-xs font-semibold text-ink shadow"
                style={{ left: `${betPos.left}%`, top: `${betPos.top}%` }}
              >
                {t('table.bb', { amount: fmt(p.committed) })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
