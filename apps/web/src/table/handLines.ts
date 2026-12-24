import { useTranslation } from 'react-i18next';
import { useContext } from 'react';
import type { Action, Card, Street } from '@pokermate/shared';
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

/** One line of the log, with the stage it belongs to. */
export interface HandEntry {
  kind: 'post' | 'street' | 'action' | 'result';
  street: Street;
  text: string;
  /** Who acted and how, for `action` entries. */
  seat?: number;
  type?: Action['type'];
}

export function useHandLines(hand: LogHand): string[] {
  return useHandEntries(hand).map((e) => e.text);
}

export function useHandEntries(hand: LogHand): HandEntry[] {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const name = useSeatName();
  const hero = useContext(HeroSeatContext);
  // The hero gets their own wording ("You fold", not "You folds").
  const say = (seat: number, key: string, values: Record<string, string> = {}) =>
    seat === hero ? t(`log.you.${key}`, values) : t(`log.${key}`, { name: name(seat), ...values });
  const entries: HandEntry[] = [];
  let street: Street = 'preflop';
  for (const p of hand.posts) {
    entries.push({ kind: 'post', street, text: say(p.seat, p.kind, { amount: fmt(p.amount) }) });
  }
  const boardAt = { flop: 3, turn: 4, river: 5 } as const;
  const startStreet = (s: keyof typeof boardAt) => {
    street = s;
    const cards = hand.board.slice(0, boardAt[s]).map(cardText).join(' ');
    entries.push({ kind: 'street', street, text: `${t(`log.street.${s}`)}: ${cards}` });
  };
  const result = (text: string) => entries.push({ kind: 'result', street, text });
  for (const a of hand.actions) {
    if (a.street !== street && a.street in boardAt) {
      startStreet(a.street as keyof typeof boardAt);
    }
    const act = a.action;
    const amount =
      act.type === 'call' ? act.amount : act.type === 'bet' ? act.amount : 'to' in act ? act.to : 0;
    entries.push({
      kind: 'action',
      street,
      seat: a.seat,
      type: act.type,
      text: say(a.seat, act.type, { amount: fmt(amount) }),
    });
  }
  // Board cards dealt after the last action (e.g. run-outs when players are all-in). A hand run
  // more than once lists each full board with its winners instead.
  const boards = hand.result?.boards;
  if (!boards)
    for (const s of ['flop', 'turn', 'river'] as const) {
      const order = ['preflop', 'flop', 'turn', 'river'];
      if (hand.board.length >= boardAt[s] && order.indexOf(s) > order.indexOf(street))
        startStreet(s);
    }
  const r = hand.result;
  if (r) {
    if (r.returned) {
      result(say(r.returned.seat, 'returned', { amount: fmt(r.returned.amount) }));
    }
    for (const seat of r.showdown?.shown ?? []) {
      const p = hand.players.find((x) => x.seat === seat);
      if (p) result(say(seat, 'shows', { cards: p.hole.map(cardText).join(' ') }));
    }
    r.pots.forEach((pot, i) => {
      if (boards && pot.run !== undefined && pot.run !== r.pots[i - 1]?.run) {
        const cards = boards[pot.run]!.map(cardText).join(' ');
        result(t('log.board', { n: pot.run + 1, cards }));
      }
      const share = Math.floor(pot.amount / pot.winners.length);
      const key = handCategoryKey(pot.winningHand);
      for (const w of pot.winners) {
        result(
          key
            ? say(w, 'wonWith', { amount: fmt(share), hand: t(`hands.${key}`) })
            : say(w, 'won', { amount: fmt(share) }),
        );
      }
    });
  }
  return entries;
}
