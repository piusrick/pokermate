import { chipsToBb, type Card } from '@pokermate/shared';
import type { TFunction } from 'i18next';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import type { AmountDisplay } from '../game/setup';
import { useGame } from '../game/store';
import { HERO_SEAT } from '../game/setup';

/** Amounts on screen are always in big blinds: 250 chips with a 100-chip big blind is "2.5". */
export function bb(chips: number, bigBlind = 100): string {
  return chipsToBb(chips, bigBlind);
}

/** Big blinds typed by the player, converted to whole chips. */
export function bbToChips(value: number, bigBlind = 100): number {
  return Math.round(value * bigBlind);
}

export function seatName(
  t: TFunction,
  seat: number,
  names?: Record<number, string>,
  heroSeat = HERO_SEAT,
): string {
  if (seat === heroSeat) return t('table.you');
  return names?.[seat] ?? t('bots.name', { n: seat });
}

/** Seat names for a stored hand shown outside its game (the replayer); overrides the session's names. */
export const SeatNamesContext = createContext<Record<number, string> | null>(null);

/** Which seat is "you" (seat 0 at the bot table; any seat in a private room). */
export const HeroSeatContext = createContext<number>(HERO_SEAT);

/** Chips or big blinds, when not taken from the bot game (private rooms). */
export const AmountDisplayContext = createContext<AmountDisplay | null>(null);

/** Seat names for the current game: "You" for the hero, the bot's name otherwise. */
export function useSeatName(): (seat: number) => string {
  const { t } = useTranslation();
  const sessionNames = useGame((s) => s.session?.botNames);
  const override = useContext(SeatNamesContext);
  const names = override ?? sessionNames;
  const hero = useContext(HeroSeatContext);
  return (seat) => seatName(t, seat, names, hero);
}

export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' } as const;

export function cardText(card: Card): string {
  const rank = card[0] === 'T' ? '10' : card[0]!;
  return `${rank}${SUIT_SYMBOL[card[1] as keyof typeof SUIT_SYMBOL]}`;
}

/** How far (radians) the middle two of four seats on one side of a flat table move apart. */
const MIDDLE_NUDGE = (5 * Math.PI) / 180;

/** Where seat `i` sits around the oval, as percentages; the hero is always at the bottom. */
export function seatPosition(
  seat: number,
  tableSize: number,
  radius = { x: 44, y: 40 },
  heroSeat = HERO_SEAT,
  heroGap = 0,
  dealerGap = 0,
  spread: 'height' | 'angle' = 'height',
) {
  // Seats go round the oval with the hero at the bottom. heroGap (radians) keeps the two seats
  // beside the hero at least that far round from it, sharing the rest of the oval evenly, so a
  // crowded table on a narrow phone does not put a neighbour on top of the hero's seat.
  const k = (((seat - heroSeat) % tableSize) + tableSize) % tableSize;
  if (dealerGap > 0 && k > 0) {
    // The dealer sits at the top: share the players between the two sides and leave the top free.
    const onLeft = Math.ceil((tableSize - 1) / 2);
    const side = k <= onLeft ? onLeft : tableSize - 1 - onLeft;
    // 1 is the seat next to the hero on either side.
    const n = k <= onLeft ? k : tableSize - k;
    // Spread each side by height so that neighbours do not crowd each other, or by angle on a
    // very flat table, where the ones in the middle also need to step outwards.
    const first = Math.max(heroGap, dealerGap);
    const low = Math.cos(first);
    const high = -Math.cos(dealerGap);
    // Heads-up, the opponent sits up beside the dealer rather than level with the board.
    const height =
      tableSize === 2
        ? high
        : side === 1
          ? 0
          : side === 2
            ? (n === 1 ? low : high) * 0.75
            : low + ((high - low) * (n - 1)) / (side - 1);
    const step = (Math.PI - dealerGap - first) / (side - 1);
    // Four down one side: the middle two sit at almost the same distance out, so they need more
    // height between them; the outer two already stand further in.
    const apart = side === 4 ? (n === 2 ? -MIDDLE_NUDGE : n === 3 ? MIDDLE_NUDGE : 0) : 0;
    const round =
      spread === 'angle' && side > 2 ? first + step * (n - 1) + apart : Math.acos(height);
    const a = Math.PI / 2 + (k <= onLeft ? round : -round);
    return { left: 50 + radius.x * Math.cos(a), top: 50 + radius.y * Math.sin(a) };
  }
  const even = (2 * Math.PI) / tableSize;
  const gap = Math.max(even, heroGap);
  const angle =
    k === 0
      ? Math.PI / 2
      : gap === even || tableSize <= 2
        ? Math.PI / 2 + even * k
        : Math.PI / 2 + gap + ((2 * Math.PI - 2 * gap) * (k - 1)) / (tableSize - 2);
  return { left: 50 + radius.x * Math.cos(angle), top: 50 + radius.y * Math.sin(angle) };
}

/** Format chips for the screen: "30,000" in chips mode, "100bb" in big-blind mode. */
export function formatAmount(
  chips: number,
  bigBlind: number,
  mode: AmountDisplay,
  lang: string,
): string {
  if (mode === 'bb') return `${chipsToBb(chips, bigBlind)}bb`;
  const sign = chips < 0 ? '-' : '';
  return sign + new Intl.NumberFormat(lang).format(Math.abs(chips));
}

/** The current game's display mode (chips unless the player chose big blinds). */
export function useAmountDisplay(): AmountDisplay {
  const game = useGame((s) => s.session?.setup.amountDisplay ?? 'chips');
  return useContext(AmountDisplayContext) ?? game;
}

/** A formatter for amounts at this table, following the player's display choice. */
export function useFormatAmount(bigBlind: number): (chips: number) => string {
  const mode = useAmountDisplay();
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  return (chips) => formatAmount(chips, bigBlind, mode, lang);
}
