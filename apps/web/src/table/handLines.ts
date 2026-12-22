import { useTranslation } from 'react-i18next';
import { useContext } from 'react';
import type { Card } from '@pokermate/shared';
import type { HandState } from '@pokermate/engine';
import { cardText, HeroSeatContext, useFormatAmount, useSeatName } from './format';

/** What the hand log needs: a full hand, or what one player saw (their own cards and shown cards). */
export type LogHand = Pick<HandState, 'posts' | 'actions' | 'board' | 'bigBlind' | 'result'> & {
  players: readonly { seat: number; hole: readonly Card[] }[];
};

/** "flush Ah 9h 7h 4h 2h" -> "flush" (the engine's language-neutral hand text). */
export function handCategoryKey(winningHand: string | undefined): string | null {
  return winningHand ? (winningHand.split(' ')[0] ?? null) : null;
}

export function useHandLines(hand: LogHand): string[] {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const name = useSeatName();
  const hero = useContext(HeroSeatContext);
  // The hero gets their own wording ("You fold", not "You folds").
  const say = (seat: number, key: string, values: Record<string, string> = {}) =>
    seat === hero ? t(`log.you.${key}`, values) : t(`log.${key}`, { name: name(seat), ...values });
  const lines: string[] = [];
  for (const p of hand.posts) {
    lines.push(say(p.seat, p.kind, { amount: fmt(p.amount) }));
  }
  let street = 'preflop';
  const boardAt = { flop: 3, turn: 4, river: 5 } as const;
  const streetLine = (s: keyof typeof boardAt) =>
    `${t(`log.street.${s}`)}: ${hand.board.slice(0, boardAt[s]).map(cardText).join(' ')}`;
  for (const a of hand.actions) {
    if (a.street !== street && a.street in boardAt) {
      street = a.street;
      lines.push(streetLine(a.street as keyof typeof boardAt));
    }
    const act = a.action;
    const amount =
      act.type === 'call' ? act.amount : act.type === 'bet' ? act.amount : 'to' in act ? act.to : 0;
    lines.push(say(a.seat, act.type, { amount: fmt(amount) }));
  }
  // Board cards dealt after the last action (e.g. run-outs when players are all-in).
  for (const s of ['flop', 'turn', 'river'] as const) {
    const order = ['preflop', 'flop', 'turn', 'river'];
    if (hand.board.length >= boardAt[s] && order.indexOf(s) > order.indexOf(street)) {
      street = s;
      lines.push(streetLine(s));
    }
  }
  const r = hand.result;
  if (r) {
    if (r.returned) {
      lines.push(say(r.returned.seat, 'returned', { amount: fmt(r.returned.amount) }));
    }
    for (const seat of r.showdown?.shown ?? []) {
      const p = hand.players.find((x) => x.seat === seat);
      if (p) lines.push(say(seat, 'shows', { cards: p.hole.map(cardText).join(' ') }));
    }
    for (const pot of r.pots) {
      const share = Math.floor(pot.amount / pot.winners.length);
      const key = handCategoryKey(pot.winningHand);
      for (const w of pot.winners) {
        lines.push(
          key
            ? say(w, 'wonWith', { amount: fmt(share), hand: t(`hands.${key}`) })
            : say(w, 'won', { amount: fmt(share) }),
        );
      }
    }
  }
  return lines;
}
