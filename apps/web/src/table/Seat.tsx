import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PlayerViewSeat } from '@pokermate/engine';
import type { Card as CardCode } from '@pokermate/shared';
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
  /** What the player showed at a showdown, e.g. "Flush, A high". */
  handName?: string | undefined;
  /** The cards of the winning hand, once there has been a showdown; others are dimmed. */
  winning?: ReadonlySet<CardCode> | undefined;
  /** A short remark shown in a speech bubble. */
  remark?: string | undefined;
  /** Phone layout: smaller picture, cards and plate; the bot's style moves into a tooltip. */
  compact?: boolean;
  /** Eight or more at the table: shorter names on a phone. */
  crowded?: boolean;
  /** The side of the seat that faces the middle of the table; hidden cards sit there. */
  inward?: 'left' | 'right';
  /** A new hand: when each card leaves the dealer (ms). The way there is --dx/--dy, set outside. */
  dealDelays?: [number, number] | undefined;
}

/** Flight time of a hole card; matches `.animate-fly` in styles.css. */
const FLIGHT_MS = 300;

/**
 * One player: a round picture with a dark name-and-stack plate below it. Cards the viewer can see
 * take the picture's place; hidden cards sit at its side. The plate keeps the same size all hand,
 * so nothing jumps. Its colours are fixed, not theme tokens: the table is dark in both themes.
 */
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
  handName,
  winning,
  remark,
  compact = false,
  crowded = false,
  inward = 'right',
  dealDelays,
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const nameOf = useSeatName();
  const cards = player.holeCards;
  const name = nameOf(player.seat);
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
  const faceSize = compact ? (isHero ? 'md' : 'xs') : isHero ? 'lg' : 'md';
  const wins = won > 0;
  const allInEmpty = player.allIn && player.stack === 0;

  const faces = cards?.map((c, i) => {
    // Your own cards arrive face down and turn over; cards shown at showdown just turn.
    const landed = isHero && dealDelays ? dealDelays[i]! + FLIGHT_MS : null;
    const face = (
      <Card
        key={c}
        card={c}
        size={faceSize}
        dim={player.folded || (winning !== undefined && !(wins && winning.has(c)))}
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
  });

  // The plate's last line: one thing at a time, the most important first.
  const status = wins ? (
    <span className="font-bold text-amber-300">{t('table.wins', { amount: fmt(won) })}</span>
  ) : player.allIn ? (
    <span className="font-bold text-red-300">{t('table.allIn')}</span>
  ) : player.folded ? (
    t('table.folded')
  ) : thinking ? (
    t('table.thinking')
  ) : profileKey ? (
    t(profileKey)
  ) : null;

  return (
    <div
      data-testid={`seat-${player.seat}`}
      aria-current={isTurn ? 'true' : undefined}
      title={profileKey ? t(profileKey) : undefined}
      className="relative flex flex-col items-center"
    >
      {remark && (
        <p
          key={remark}
          data-testid={`remark-${player.seat}`}
          className={`animate-pop absolute z-30 w-max bottom-full ${compact && handName ? 'mb-5' : 'mb-1'} ${compact ? `max-w-28 ${inward === 'right' ? 'left-0' : 'right-0'}` : 'max-w-40'} rounded-xl bg-white px-2 py-1 text-xs text-slate-900 shadow-md`}
        >
          {remark}
        </p>
      )}
      <div className={`relative flex justify-center ${compact ? 'min-h-10' : 'min-h-16'}`}>
        {faces ? (
          <div
            className={`flex items-end ${compact ? 'gap-0.5' : 'gap-1'} ${wins ? 'drop-shadow-[0_0_14px_#fbbf24]' : ''}`}
          >
            {faces}
          </div>
        ) : (
          <>
            <div className={player.folded ? 'brightness-75 grayscale' : ''}>
              <Avatar name={player.name} size={compact ? 42 : 64} />
            </div>
            {inHand && !player.folded && (
              <div
                className={`absolute z-10 flex ${compact ? 'bottom-1' : 'bottom-2'} ${inward === 'right' ? 'left-[72%]' : 'right-[72%]'}`}
              >
                {[0, 1].map((i) => (
                  <div key={i} className={i ? '-ml-2 rotate-8' : '-rotate-8'}>
                    {fly(i, <Card card={null} size={compact ? 'xs' : 'back'} />)}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
        {handName && (
          <p
            data-testid={`hand-name-${player.seat}`}
            className={`animate-pop absolute z-20 w-max rounded-md font-semibold shadow-md ${compact ? 'bottom-full mb-0.5 px-1 text-[10px]' : 'bottom-1.5 px-2 text-xs leading-5'} ${wins ? 'bg-amber-300 text-slate-900' : 'bg-slate-200 text-slate-900'}`}
          >
            {handName}
          </p>
        )}
      </div>
      <div
        className={`relative z-20 -mt-1.5 flex flex-col justify-center rounded-lg bg-[#1c1e22] text-center text-white shadow-lg ring-1 ${
          compact
            ? `px-1 py-0.5 ${crowded ? 'w-16' : 'w-20'}`
            : `min-h-15 px-1.5 py-0.5 ${isHero ? 'w-36' : 'w-30'}`
        } ${isTurn ? 'animate-turn ring-2 ring-amber-400' : wins ? 'animate-win ring-2 ring-amber-300' : 'ring-white/15'}`}
      >
        {position && (
          <span
            data-testid={`position-${player.seat}`}
            title={t('positions.help')}
            className={`absolute ${compact ? '-top-2.5' : '-top-2'} ${inward === 'right' ? '-left-1.5' : '-right-1.5'} rounded px-1 font-bold tracking-wide shadow ${compact ? 'text-[9px]' : 'text-[11px]'} ${
              position === 'SB' || position === 'BB'
                ? 'bg-amber-300 text-amber-950'
                : 'bg-teal-100 text-teal-950'
            }`}
          >
            {t(`positions.${position}`)}
          </span>
        )}
        <div
          title={name}
          // On a phone the winner's "+150,300" takes the name's line, so the plate does not grow.
          className={
            compact && wins
              ? 'sr-only'
              : `truncate font-medium ${player.folded ? 'text-slate-300' : ''} ${compact ? 'text-[11px] leading-4' : 'text-sm leading-5'}`
          }
        >
          {name}
        </div>
        {/* Not next to the position badge: Safari would read the two as one word, "BTND". */}
        {isButton && (
          <span
            title={t('table.dealer')}
            aria-label={t('table.dealer')}
            role="img"
            className={`absolute -top-2.5 ${inward === 'right' ? '-right-2' : '-left-2'} inline-flex items-center justify-center rounded-full bg-white font-bold text-slate-900 shadow-md ring-2 ring-slate-400 ${compact ? 'size-4 text-[9px]' : 'size-6 text-xs'}`}
          >
            D
          </span>
        )}
        {compact && wins && (
          <div className="text-[11px] leading-4 font-bold text-amber-300">
            <span aria-hidden="true">+{fmt(won)}</span>
            <span className="sr-only">{t('table.wins', { amount: fmt(won) })}</span>
          </div>
        )}
        <div
          // On a phone "All-in" takes the place of the empty stack.
          className={
            compact && allInEmpty
              ? 'sr-only'
              : `font-bold text-yellow-100 ${compact ? 'text-[13px] leading-4' : 'text-base leading-5'}`
          }
          data-testid={`stack-${player.seat}`}
        >
          {t('table.bb', { amount: fmt(player.stack) })}
        </div>
        {compact ? (
          player.allIn && !wins ? (
            <div className={allInEmpty ? 'text-[13px] leading-4' : 'sr-only'}>{status}</div>
          ) : (
            (player.folded || thinking) && <span className="sr-only">{status}</span>
          )
        ) : (
          status && <div className="truncate text-xs leading-4 text-slate-300">{status}</div>
        )}
      </div>
    </div>
  );
}
