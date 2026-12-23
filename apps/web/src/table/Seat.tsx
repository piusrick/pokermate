import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlayerViewSeat } from '@pokermate/engine';
import { Avatar } from './Avatar';
import { Card } from './Card';
import { useFormatAmount, useSeatName } from './format';

interface Props {
  player: PlayerViewSeat;
  bigBlind: number;
  isButton: boolean;
  /** Position name for this hand, e.g. BTN, SB, BB, UTG. */
  position?: string | undefined;
  isTurn: boolean;
  isHero: boolean;
  profileKey?: string | undefined;
  /** Show card backs for players still in the hand whose cards are hidden. */
  inHand: boolean;
  thinking: boolean;
  /** Chips won at the end of the hand (0 if none). */
  won?: number;
  /** A short remark shown in a speech bubble. */
  remark?: string | undefined;
  /** Phone layout: smaller cards and box; no picture; the bot's style moves into a tooltip. */
  compact?: boolean;
  /** Eight or more at the table: smaller cards, and shorter names on a phone. */
  crowded?: boolean;
  /** A new hand: when each card leaves the dealer (ms). The way there is --dx/--dy, set outside. */
  dealDelays?: [number, number] | undefined;
}

/** Flight time of a hole card; matches `.animate-fly` in styles.css. */
const FLIGHT_MS = 300;

export function Seat({
  player,
  bigBlind,
  isButton,
  position,
  isTurn,
  isHero,
  profileKey,
  inHand,
  thinking,
  won = 0,
  remark,
  compact = false,
  crowded = false,
  dealDelays,
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const nameOf = useSeatName();
  const cards = player.holeCards;
  const fly = (i: number, card: ReactNode) =>
    dealDelays ? (
      <div
        key={i}
        className="animate-fly relative"
        style={{ animationDelay: `${dealDelays[i]}ms` }}
      >
        {card}
      </div>
    ) : (
      card
    );
  const faceSize = compact ? (isHero ? 'md' : 'xs') : isHero ? 'lg' : crowded ? 'sm' : 'md';
  const dealerButton = (
    <span
      title={t('table.dealer')}
      aria-label={t('table.dealer')}
      className={`inline-flex size-5 items-center justify-center rounded-full bg-ink text-[10px] font-bold text-panel ${compact ? 'absolute -top-2 -right-2 ring-2 ring-panel' : 'ml-1'}`}
    >
      D
    </span>
  );
  return (
    <div
      data-testid={`seat-${player.seat}`}
      aria-current={isTurn ? 'true' : undefined}
      title={compact && profileKey ? t(profileKey) : undefined}
      className={`relative flex flex-col items-center ${compact ? 'gap-0.5' : 'min-w-28 gap-1'}`}
    >
      {remark && (
        <p
          key={remark}
          data-testid={`remark-${player.seat}`}
          className={`animate-pop absolute -top-9 z-10 w-max ${compact ? 'max-w-28' : 'max-w-40'} rounded-xl bg-panel px-2 py-1 text-xs text-ink shadow-md ring-1 ring-line`}
        >
          {remark}
        </p>
      )}
      <div className="flex gap-1">
        {cards
          ? cards.map((c, i) => {
              // Your own cards arrive face down and turn over; cards shown at showdown just turn.
              const landed = isHero && dealDelays ? dealDelays[i]! + FLIGHT_MS : null;
              const face = (
                <Card
                  key={c}
                  card={c}
                  size={faceSize}
                  dim={player.folded}
                  deal
                  delayMs={landed === null ? 0 : landed + 110}
                />
              );
              if (landed === null) return face;
              return fly(
                i,
                <>
                  {face}
                  <div
                    className="animate-turn-back table-ghost absolute inset-0"
                    style={{ animationDelay: `${landed}ms` }}
                  >
                    <Card card={null} size={faceSize} />
                  </div>
                </>,
              );
            })
          : inHand && !player.folded
            ? [0, 1].map((i) => fly(i, <Card key={i} card={null} size={faceSize} />))
            : null}
      </div>
      <div
        className={`relative rounded-xl text-center shadow ${compact ? 'px-1.5 py-0.5' : 'px-3 py-1'} ${isTurn ? 'animate-turn bg-amber-100 ring-2 ring-amber-400' : won > 0 ? 'animate-win bg-amber-50 ring-2 ring-amber-300' : 'bg-panel'}`}
      >
        {/* On a phone the button sits on the corner, so it does not widen the box. */}
        {isButton && compact && dealerButton}
        <div className={`flex items-center gap-2 ${compact && player.folded ? 'grayscale' : ''}`}>
          {!isHero && !compact && <Avatar name={player.name} />}
          <div>
            <div
              title={compact ? nameOf(player.seat) : undefined}
              className={`font-semibold text-ink ${compact ? `${crowded ? 'max-w-14' : 'max-w-20'} truncate text-xs` : 'text-sm'}`}
            >
              {nameOf(player.seat)}
              {isButton && !compact && dealerButton}
            </div>
            {position && (
              <div
                data-testid={`position-${player.seat}`}
                title={t('positions.help')}
                className={
                  // The winner's "+150,300" takes this line on a phone, so the box does not grow.
                  (compact && won > 0 ? 'sr-only ' : '') +
                  'mx-auto mt-0.5 w-fit rounded-md px-1.5 text-[11px] font-bold tracking-wide ' +
                  (position === 'BTN'
                    ? 'bg-ink text-panel'
                    : position === 'SB' || position === 'BB'
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-accent-soft text-accent-strong')
                }
              >
                {t(`positions.${position}`)}
              </div>
            )}
            {profileKey && !compact && <div className="text-xs text-muted">{t(profileKey)}</div>}
            <div
              // On a phone "All-in" takes the place of the empty stack, so the box stays small.
              className={
                compact && player.allIn && player.stack === 0
                  ? 'sr-only'
                  : `font-bold text-accent-strong ${compact ? 'text-sm' : 'text-base'}`
              }
              data-testid={`stack-${player.seat}`}
            >
              {t('table.bb', { amount: fmt(player.stack) })}
            </div>
            {player.folded &&
              (compact ? (
                <span className="sr-only">{t('table.folded')}</span>
              ) : (
                <div className="text-xs text-muted">{t('table.folded')}</div>
              ))}
            {player.allIn && !(compact && (won > 0 || player.stack > 0)) && (
              <div className="text-xs font-semibold text-red-700">{t('table.allIn')}</div>
            )}
            {thinking && <div className="text-xs text-muted">{t('table.thinking')}</div>}
            {won > 0 && (
              <div className="text-xs font-semibold text-amber-700">
                {compact ? (
                  // A crowded phone table has no room for "Wins 150,300"; show "+150,300".
                  <>
                    <span aria-hidden="true">+{fmt(won)}</span>
                    <span className="sr-only">{t('table.wins', { amount: fmt(won) })}</span>
                  </>
                ) : (
                  t('table.wins', { amount: fmt(won) })
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
