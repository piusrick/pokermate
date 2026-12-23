import { useContext, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { positions, type PlayerView } from '@pokermate/engine';
import { getProfile } from '@pokermate/bots';
import { Card } from './Card';
import { Chips } from './Chips';
import { DealerFigure, DealerLine } from './Dealer';
import { RunBoards } from './RunBoards';
import { Seat } from './Seat';
import { HeroSeatContext, seatPosition, useFormatAmount } from './format';
import { boardDelay, dealDelays, tableMoves } from './moves';
import { useCompact } from './useCompact';

interface Props {
  view: PlayerView;
  tableSize: number;
  botProfiles: Record<number, string>;
  thinking: boolean;
  /** A bot's remark to show in a speech bubble. */
  remark?: { seat: number; text: string } | null;
  /** Seat the dealer at the head of the table, with what they say (if anything). */
  dealer?: { line?: string } | null;
  /**
   * Live play: cards and chips travel across the table. The caller gives the table a new `key`
   * for each hand. Off in the replayer, where steps also go backwards.
   */
  live?: boolean;
}

type Spot = { left: number; top: number };
/** Where the dealer's hands are, and where the pot is. */
const DECK: Spot = { left: 50, top: 12 };
const POT: Spot = { left: 50, top: 56 };

/** The way from one spot to another, for the movements in styles.css. */
function way(from: Spot, to: Spot, spin?: string): CSSProperties {
  return {
    '--dx': `${(to.left - from.left).toFixed(2)}cqw`,
    '--dy': `${(to.top - from.top).toFixed(2)}cqh`,
    ...(spin ? { '--spin': spin } : {}),
  } as CSSProperties;
}
const at = (p: Spot): CSSProperties => ({ left: `${p.left}%`, top: `${p.top}%` });
const centred = 'absolute -translate-x-1/2 -translate-y-1/2';

export function TableView({
  view,
  tableSize,
  botProfiles,
  thinking,
  remark = null,
  dealer = null,
  live = false,
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(view.bigBlind);
  const hero = useContext(HeroSeatContext);
  const compact = useCompact();
  // Deal the cards out when the table opens on a new hand. Bots may already have acted by then, so
  // a hand counts as new until this player has done something.
  const [dealing] = useState(
    () => live && view.street === 'preflop' && view.actions.every((a) => a.seat !== view.seat),
  );
  const delays = dealing ? dealDelays(view) : null;
  const moves = live ? tableMoves(view) : null;
  // Phones: a taller oval when upright, a wider one that fits the screen height when sideways.
  const shape =
    compact === 'portrait'
      ? {
          // Eight or more seats need a taller oval so the seats down each side do not touch.
          box: `relative mx-auto w-full ${dealer && tableSize === 10 ? 'mb-5' : 'mb-2'} ${dealer ? 'mt-8' : 'mt-2'} ${dealer && tableSize === 10 ? 'aspect-[3/5]' : tableSize >= 8 ? 'aspect-[2/3]' : 'aspect-[4/5]'}`,
          felt: 'absolute inset-x-[10%] inset-y-[8%] rounded-[50%] border-[6px]',
          seat: { x: dealer || tableSize >= 9 ? 40 : 37, y: dealer && tableSize === 10 ? 43 : 41 },
          bet: { x: 22, y: 26 },
          heroGap: (40 * Math.PI) / 180,
        }
      : compact === 'landscape'
        ? {
            box: `relative mx-auto mb-6 aspect-[16/10] w-full min-w-0 flex-1 ${dealer ? 'mt-5 max-w-[calc((100dvh-5.5rem)*1.6)]' : 'mt-1 max-w-[calc((100dvh-4.5rem)*1.6)]'}`,
            felt: 'absolute inset-x-[12%] inset-y-[10%] rounded-[50%] border-[6px]',
            seat: { x: 42, y: 37 },
            bet: { x: 27, y: 23 },
            heroGap: 0,
          }
        : {
            box: dealer
              ? // Eight or more seats need a taller table. With eight it shrinks on a lower screen, so the
                // action buttons under it stay in view.
                `relative mx-auto w-full ${tableSize >= 8 ? 'aspect-[5/4]' : 'aspect-[16/10]'} ${tableSize === 8 ? 'mt-14 mb-12 max-w-[clamp(50rem,calc((100dvh-21.5rem)*1.25),56rem)]' : 'mt-18 mb-16 max-w-4xl'}`
              : 'relative mx-auto my-12 aspect-[16/10] w-full max-w-4xl',
            felt: 'absolute inset-[9%] rounded-[50%] border-[10px]',
            seat: dealer ? { x: 41, y: 43 } : { x: 44, y: 40 },
            bet: dealer ? { x: 26, y: 22 } : { x: 27, y: 22 },
            heroGap: 0,
          };
  // Room for the dealer at the top, between the seats on either side.
  const dealerGap = !dealer ? 0 : ((compact === 'portrait' ? 38 : 36) * Math.PI) / 180;
  const place = (seat: number, radius: { x: number; y: number }) =>
    seatPosition(
      seat,
      tableSize,
      radius,
      hero,
      shape.heroGap,
      dealerGap,
      compact === 'landscape' ? 'angle' : 'height',
    );
  const posOf = positions(view);
  const streetBets = view.players.reduce((a, p) => a + p.committed, 0);
  // After the hand, show what was actually won (uncalled chips go back, so they are not in the pot).
  const middlePot = view.result
    ? view.result.pots.reduce((a, p) => a + p.amount, 0)
    : view.pot - streetBets;
  // Three boards fill the middle, so the pot (already shown as each winner's share) makes way.
  // An upright phone's tall table has room for both.
  const crowdedMiddle = view.result?.boards?.length === 3 && compact !== 'portrait';
  return (
    <div
      className={`${shape.box} [container-type:size]`}
      data-testid="table"
      data-compact={compact ?? undefined}
    >
      {dealer && <DealerFigure compact={compact} gesture={`${view.board.length}`} />}
      <div
        className={`${shape.felt} border-amber-900/70 bg-[radial-gradient(ellipse_at_center,oklch(0.62_0.11_160),oklch(0.48_0.1_165))] shadow-inner`}
      />
      <div
        className={`absolute left-1/2 ${crowdedMiddle ? (compact ? 'top-[41%]' : 'top-[46%]') : 'top-1/2'} flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2`}
      >
        {view.result?.boards ? (
          <RunBoards view={view} compact={compact} />
        ) : (
          <div className="flex gap-1" data-testid="board">
            {view.board.map((c, i) => (
              <Card
                key={c}
                card={c}
                size={compact ? 'sm' : 'lg'}
                deal
                delayMs={boardDelay(view, i)}
              />
            ))}
          </div>
        )}
        {middlePot > 0 && !crowdedMiddle && (
          <div
            key={live ? middlePot : 'pot'}
            className="animate-pop flex items-center gap-1.5 rounded-full bg-black/30 px-3 py-1 text-sm font-semibold text-white"
            data-testid="pot"
          >
            <Chips amount={middlePot} bigBlind={view.bigBlind} />
            {t('table.pot', { amount: fmt(middlePot) })}
          </div>
        )}
      </div>
      {dealer?.line && <DealerLine line={dealer.line} compact={compact} narrow={tableSize >= 8} />}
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
        const pos = place(p.seat, shape.seat);
        const betPos = place(p.seat, shape.bet);
        const profileId = botProfiles[p.seat];
        return (
          <div key={p.seat}>
            <div
              className={`${centred} ${remark?.seat === p.seat ? 'z-20' : ''}`}
              style={{ ...at(pos), ...(delays ? way(pos, DECK) : {}) }}
            >
              <Seat
                player={p}
                bigBlind={view.bigBlind}
                isButton={view.buttonSeat === p.seat}
                position={posOf[p.seat]}
                isTurn={view.status === 'betting' && view.toAct === p.seat}
                isHero={p.seat === hero}
                profileKey={profileId ? getProfile(profileId).nameKey : undefined}
                inHand={view.status !== 'complete'}
                thinking={thinking && view.toAct === p.seat}
                won={won}
                remark={remark?.seat === p.seat ? remark.text : undefined}
                compact={compact !== null}
                crowded={dealer !== null && tableSize >= 8}
                dealDelays={delays?.[p.seat]}
              />
            </div>
            {p.committed > 0 && view.status === 'betting' && (
              <div className={centred} style={at(betPos)}>
                <div
                  key={p.committed}
                  className={`${live ? 'animate-bet' : ''} flex items-center gap-1 rounded-full bg-panel/90 px-2 py-0.5 text-xs font-semibold text-ink shadow`}
                  style={way(betPos, pos)}
                >
                  <Chips amount={p.committed} bigBlind={view.bigBlind} />
                  {t('table.bb', { amount: fmt(p.committed) })}
                </div>
              </div>
            )}
            {moves?.collect.includes(p.seat) && (
              <Ghost key={`collect-${view.actions.length}`} kind="collect" spot={betPos}>
                <div className="animate-send table-ghost" style={way(betPos, POT)}>
                  <Chips amount={middlePot / moves.collect.length} bigBlind={view.bigBlind} />
                </div>
              </Ghost>
            )}
            {moves?.pay.includes(p.seat) && (
              <Ghost kind="pay" spot={POT}>
                <div
                  className="animate-pay table-ghost"
                  style={{ ...way(POT, pos), animationDelay: '380ms' }}
                >
                  <Chips amount={won} bigBlind={view.bigBlind} />
                </div>
              </Ghost>
            )}
            {moves?.muck === p.seat && (
              <Ghost key={`muck-${view.actions.length}`} kind="muck" spot={pos}>
                <div className="animate-send table-ghost flex" style={way(pos, DECK, '140deg')}>
                  <Card card={null} size={compact ? 'xs' : 'sm'} />
                  <Card card={null} size={compact ? 'xs' : 'sm'} />
                </div>
              </Ghost>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Something that crosses the table once and is gone; hidden from screen readers. */
function Ghost({ kind, spot, children }: { kind: string; spot: Spot; children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      data-testid={`move-${kind}`}
      className={`${centred} pointer-events-none z-10`}
      style={at(spot)}
    >
      {children}
    </div>
  );
}
