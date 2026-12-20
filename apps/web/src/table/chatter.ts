import { useTranslation } from 'react-i18next';
import type { HandState } from '@pokermate/engine';
import chatter from '../../../../data/table/chatter.json';
import { HERO_SEAT } from '../game/setup';
import { useFormatAmount, useSeatName } from './format';

type ChatEvent = keyof typeof chatter.events;

/** A stable 0..1 number from a string, so the same moment always gets the same remark. */
export function hashUnit(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 2 ** 32;
}

function eventFor(type: string): ChatEvent | null {
  if (type === 'raise' || type === 'bet') return 'raise';
  if (type === 'call') return 'call';
  if (type === 'fold') return 'fold';
  if (type === 'allIn') return 'allIn';
  return null;
}

/** Pick a remark key (e.g. "chat.raise.b") for this moment, or null to stay quiet. */
export function remarkKey(hand: HandState, moment: string, event: ChatEvent): string | null {
  if (hashUnit(`${hand.seed}:${moment}:talk`) >= chatter.chance) return null;
  const lines = chatter.events[event];
  const pick = lines[Math.floor(hashUnit(`${hand.seed}:${moment}:line`) * lines.length)]!;
  return `chat.${event}.${pick}`;
}

/** What a bot says right now: a remark on its latest action, or on winning the hand. */
export function useBotRemark(hand: HandState): { seat: number; text: string } | null {
  const { t } = useTranslation();
  if (hand.result) {
    const winner = hand.result.pots[0]?.winners[0];
    if (winner === undefined || winner === HERO_SEAT) return null;
    const key = remarkKey(hand, 'win', 'win');
    return key ? { seat: winner, text: t(key) } : null;
  }
  const last = hand.actions[hand.actions.length - 1];
  if (!last || last.seat === HERO_SEAT) return null;
  const event = eventFor(last.action.type);
  const key = event ? remarkKey(hand, String(last.seq), event) : null;
  return key ? { seat: last.seat, text: t(key) } : null;
}

/** The dealer's line: your-turn prompt, new street, whose turn, or the result. */
export function useDealerLine(hand: HandState, lastLogLine: string | undefined): string {
  const { t } = useTranslation();
  const fmt = useFormatAmount(hand.bigBlind);
  const nameOf = useSeatName();
  if (hand.status === 'complete') return lastLogLine ?? '';
  const seat = hand.toAct;
  if (seat === HERO_SEAT) {
    const hero = hand.players.find((p) => p.seat === HERO_SEAT)!;
    const toCall = hand.currentBet - hero.committed;
    const canRaise = hero.stack > toCall;
    if (toCall <= 0)
      return t(hand.currentBet > 0 ? 'dealer.yourTurnCheckRaise' : 'dealer.yourTurnCheck');
    const amount = fmt(Math.min(toCall, hero.stack));
    return t(canRaise ? 'dealer.yourTurnCall' : 'dealer.yourTurnCallOnly', { amount });
  }
  const last = hand.actions[hand.actions.length - 1];
  if (!last && hand.street === 'preflop') return t('dealer.newHand');
  if (hand.street !== 'preflop' && (!last || last.street !== hand.street)) {
    return t(`dealer.${hand.street}` as 'dealer.flop');
  }
  return seat === null ? '' : t('dealer.toAct', { name: nameOf(seat) });
}
