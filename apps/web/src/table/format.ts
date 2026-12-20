import { chipsToBb, type Card } from '@pokermate/shared';
import type { TFunction } from 'i18next';
import { HERO_SEAT } from '../game/setup';

/** Amounts on screen are always in big blinds: 250 chips with a 100-chip big blind is "2.5". */
export function bb(chips: number, bigBlind = 100): string {
  return chipsToBb(chips, bigBlind);
}

/** Big blinds typed by the player, converted to whole chips. */
export function bbToChips(value: number, bigBlind = 100): number {
  return Math.round(value * bigBlind);
}

export function seatName(t: TFunction, seat: number): string {
  return seat === HERO_SEAT ? t('table.you') : t('bots.name', { n: seat });
}

export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' } as const;

export function cardText(card: Card): string {
  const rank = card[0] === 'T' ? '10' : card[0]!;
  return `${rank}${SUIT_SYMBOL[card[1] as keyof typeof SUIT_SYMBOL]}`;
}

/** Where seat `i` sits around the oval, as percentages; the hero is always at the bottom. */
export function seatPosition(seat: number, tableSize: number, radius = { x: 44, y: 40 }) {
  const angle = Math.PI / 2 + (2 * Math.PI * (seat - HERO_SEAT)) / tableSize;
  return { left: 50 + radius.x * Math.cos(angle), top: 50 + radius.y * Math.sin(angle) };
}
