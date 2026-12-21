import { useTranslation } from 'react-i18next';
import type { HandState } from '@pokermate/engine';
import chatter from '../../../../data/table/chatter.json';
import { HERO_SEAT } from '../game/setup';
import { useGame } from '../game/store';
import human from '../../../../data/bots/human.json';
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

/** How often a bot of this style talks (quiet nits, chatty maniacs). */
export function talkChance(profileId: string | undefined): number {
  return (chatter.byStyle as Record<string, number>)[profileId ?? ''] ?? chatter.chance;
}

/** Pick a remark key (e.g. "chat.raise.b") for this moment, or null to stay quiet. */
export function remarkKey(
  hand: HandState,
  moment: string,
  event: ChatEvent,
  chance: number = chatter.chance,
): string | null {
  if (hashUnit(`${hand.seed}:${moment}:talk`) >= chance) return null;
  const lines = chatter.events[event];
  const pick = lines[Math.floor(hashUnit(`${hand.seed}:${moment}:line`) * lines.length)]!;
  return `chat.${event}.${pick}`;
}

/**
 * What a bot says after a hand: a bad-beat moan from a big loser at showdown, a "nice hand" when
 * the hero wins a big showdown, or the winner's thanks.
 */
export function resultRemark(
  hand: HandState,
  styleOf: (seat: number) => string | undefined,
): { seat: number; key: string } | null {
  const result = hand.result;
  if (!result) return null;
  const net = result.netResult;
  const bots = hand.players.map((p) => p.seat).filter((s) => s !== HERO_SEAT);
  if (result.showdown) {
    const loser = bots
      .filter((s) => (net[s] ?? 0) <= -human.tilt.lossBb * hand.bigBlind)
      .sort((a, b) => (net[a] ?? 0) - (net[b] ?? 0))[0];
    if (loser !== undefined) {
      const key = remarkKey(hand, 'badBeat', 'badBeat', talkChance(styleOf(loser)) * 2);
      if (key) return { seat: loser, key };
    }
    if ((net[HERO_SEAT] ?? 0) >= chatter.bigPotBb * hand.bigBlind) {
      const seat = bots[Math.floor(hashUnit(`${hand.seed}:nice:who`) * bots.length)];
      if (seat !== undefined) {
        const key = remarkKey(hand, 'niceHand', 'niceHand', talkChance(styleOf(seat)));
        if (key) return { seat, key };
      }
    }
  }
  const winner = result.pots[0]?.winners[0];
  if (winner === undefined || winner === HERO_SEAT) return null;
  const key = remarkKey(hand, 'win', 'win', talkChance(styleOf(winner)));
  return key ? { seat: winner, key } : null;
}

/** What a bot says right now: a long think, a remark on its latest action, or on the result. */
export function useBotRemark(hand: HandState): { seat: number; text: string } | null {
  const { t } = useTranslation();
  const session = useGame((s) => s.session);
  const tilt = useGame((s) => s.botTilt);
  const tank = useGame((s) => s.botTank);
  const styleOf = (seat: number) =>
    hand.config.seats.find((x) => x.seat === seat)?.botProfileId ?? session?.botProfiles[seat];
  if (hand.result) {
    const r = resultRemark(hand, styleOf);
    return r ? { seat: r.seat, text: t(r.key) } : null;
  }
  if (tank !== null && tank === hand.toAct) {
    const key = remarkKey(hand, `${hand.actions.length}:tank`, 'tank', 1);
    return key ? { seat: tank, text: t(key) } : null;
  }
  const last = hand.actions[hand.actions.length - 1];
  if (!last || last.seat === HERO_SEAT) return null;
  let event = eventFor(last.action.type);
  // A bot on tilt says so when it bets or raises.
  if ((event === 'raise' || event === 'allIn') && (tilt[last.seat] ?? 0) > 0) event = 'tilt';
  const key = event
    ? remarkKey(hand, String(last.seq), event, talkChance(styleOf(last.seat)))
    : null;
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
