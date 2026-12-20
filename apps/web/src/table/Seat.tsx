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
}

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
}: Props) {
  const { t } = useTranslation();
  const fmt = useFormatAmount(bigBlind);
  const nameOf = useSeatName();
  const cards = player.holeCards;
  return (
    <div
      data-testid={`seat-${player.seat}`}
      aria-current={isTurn ? 'true' : undefined}
      className={`relative flex min-w-28 flex-col items-center gap-1 ${player.folded ? 'opacity-60' : ''}`}
    >
      {remark && (
        <p
          key={remark}
          data-testid={`remark-${player.seat}`}
          className="animate-pop absolute -top-9 z-10 max-w-40 rounded-xl bg-white px-2 py-1 text-xs text-ink shadow-md ring-1 ring-line"
        >
          {remark}
        </p>
      )}
      <div className="flex gap-1">
        {cards
          ? cards.map((c) => (
              <Card key={c} card={c} size={isHero ? 'lg' : 'md'} dim={player.folded} deal />
            ))
          : inHand && !player.folded
            ? [0, 1].map((i) => <Card key={i} card={null} />)
            : null}
      </div>
      <div
        className={`rounded-xl px-3 py-1 text-center shadow ${isTurn ? 'bg-amber-100 ring-2 ring-amber-400' : won > 0 ? 'bg-amber-50 ring-2 ring-amber-300' : 'bg-white'}`}
      >
        <div className="flex items-center gap-2">
          {!isHero && <Avatar name={player.name} />}
          <div>
            <div className="text-sm font-semibold text-ink">
              {nameOf(player.seat)}
              {isButton && (
                <span
                  title={t('table.dealer')}
                  aria-label={t('table.dealer')}
                  className="ml-1 inline-flex size-5 items-center justify-center rounded-full bg-ink text-[10px] font-bold text-white"
                >
                  D
                </span>
              )}
            </div>
            {position && (
              <div
                data-testid={`position-${player.seat}`}
                title={t('positions.help')}
                className={
                  'mx-auto mt-0.5 w-fit rounded-md px-1.5 text-[11px] font-bold tracking-wide ' +
                  (position === 'BTN'
                    ? 'bg-ink text-white'
                    : position === 'SB' || position === 'BB'
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-accent-soft text-accent-strong')
                }
              >
                {t(`positions.${position}`)}
              </div>
            )}
            {profileKey && <div className="text-xs text-muted">{t(profileKey)}</div>}
            <div
              className="text-base font-bold text-accent-strong"
              data-testid={`stack-${player.seat}`}
            >
              {t('table.bb', { amount: fmt(player.stack) })}
            </div>
            {player.folded && <div className="text-xs text-muted">{t('table.folded')}</div>}
            {player.allIn && (
              <div className="text-xs font-semibold text-red-600">{t('table.allIn')}</div>
            )}
            {thinking && <div className="text-xs text-muted">{t('table.thinking')}</div>}
            {won > 0 && (
              <div className="text-xs font-semibold text-amber-700">
                {t('table.wins', { amount: fmt(won) })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
