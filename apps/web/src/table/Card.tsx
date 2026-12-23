import type { Card as CardCode } from '@pokermate/shared';
import { useSettings } from '../settings/store';
import { cardText, SUIT_SYMBOL } from './format';

const TWO_COLOUR = {
  s: 'text-slate-900',
  h: 'text-red-600',
  d: 'text-red-600',
  c: 'text-slate-900',
} as const;
const FOUR_COLOUR = {
  s: 'text-slate-900',
  h: 'text-red-600',
  d: 'text-blue-600',
  c: 'text-green-700',
} as const;

/** Text colour for a suit symbol, in the two- or four-colour deck. */
export function suitColour(symbol: string, four: boolean): string {
  const suit = (Object.keys(SUIT_SYMBOL) as (keyof typeof SUIT_SYMBOL)[]).find(
    (s) => SUIT_SYMBOL[s] === symbol,
  );
  return suit ? (four ? FOUR_COLOUR : TWO_COLOUR)[suit] : '';
}

interface Props {
  card: CardCode | null;
  /** `back` is only for the small face-down cards beside a player's picture. */
  size?: 'xs' | 'back' | 'sm' | 'md' | 'lg';
  /** Defaults to the Settings choice. */
  fourColour?: boolean;
  dim?: boolean;
  /** Flip in when first shown (new board cards, a new hand). */
  deal?: boolean;
  /** Delay before the flip, so the flop's three cards come out one after another. */
  delayMs?: number;
}

/** A large, readable playing card. `null` draws the card back. */
export function Card({
  card,
  size = 'md',
  fourColour,
  dim = false,
  deal = false,
  delayMs = 0,
}: Props) {
  const fourSetting = useSettings((s) => s.fourColour);
  const motion = useSettings((s) => s.motion);
  const four = fourColour ?? fourSetting;
  const flip = deal && motion !== 'off';
  const delay = flip && motion === 'normal' ? delayMs : 0;
  const box =
    size === 'lg'
      ? 'h-20 w-14 text-2xl sm:h-24 sm:w-16 sm:text-3xl'
      : size === 'xs'
        ? card
          ? 'h-9 w-6 text-sm'
          : 'h-6 w-4'
        : size === 'back'
          ? 'h-10 w-7'
          : size === 'sm'
            ? 'h-11 w-8 text-base'
            : 'h-14 w-10 text-lg sm:h-16 sm:w-12 sm:text-xl';
  if (!card) {
    return (
      <div
        aria-hidden="true"
        className={`${box} ${size === 'xs' ? 'rounded-sm border' : 'rounded-lg border-2'} border-white bg-[repeating-linear-gradient(45deg,var(--color-accent-strong)_0_6px,var(--color-accent)_6px_12px)] shadow-md`}
      />
    );
  }
  const suit = card[1] as keyof typeof SUIT_SYMBOL;
  const colour = (four ? FOUR_COLOUR : TWO_COLOUR)[suit];
  const text = cardText(card);
  return (
    <div
      role="img"
      aria-label={text}
      data-card={card}
      style={delay ? { animationDelay: `${delay}ms` } : undefined}
      className={`${box} ${colour} ${dim ? 'brightness-60' : ''} ${flip ? 'animate-deal' : ''} relative ${size === 'xs' ? 'rounded' : 'rounded-lg'} overflow-hidden bg-linear-to-b from-white to-slate-100 font-bold leading-none shadow-md ring-1 ring-slate-300`}
    >
      {/* Rank and suit in the corner, so a half-covered card still reads; one big suit across. */}
      <span className="absolute top-[6%] left-[8%] flex flex-col items-center tracking-tighter">
        {text.slice(0, -1)}
        <span aria-hidden="true" className={size === 'xs' ? '' : 'text-[0.62em]'}>
          {SUIT_SYMBOL[suit]}
        </span>
      </span>
      {size !== 'xs' && size !== 'sm' && (
        <span aria-hidden="true" className="absolute right-[7%] bottom-[5%] text-[1.35em]">
          {SUIT_SYMBOL[suit]}
        </span>
      )}
    </div>
  );
}
