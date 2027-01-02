import type { Action, Card, PlayKind, ReviewedDecision } from '@pokermate/shared';
import {
  applyAction,
  arrangeDeck,
  createHand,
  playerView,
  positions,
  seededRng,
  type HandConfig,
  type HandState,
  type PlayerView,
} from '@pokermate/engine';
import { DEFAULT_THRESHOLD, type ChartAction, type RangePack } from '@pokermate/trainer';
import { advise } from './advice';
import { DEFAULT_DATA } from './data';
import { equityAgainst } from './postflop';
import { judgeSpot, kindOf, POSTFLOP_DRILL, seedFrom, SPOT_SEAT } from './postflopDrill';
import { readOpponent } from './reads';
import { preflopLine } from './spot';

/** A finished hand as the player saw it, turned so the player sits in seat 0. */
export interface ReviewHand {
  id: string;
  table: HandConfig;
  heroCards: [Card, Card];
  board: Card[];
  actions: Action[];
  styles: Record<number, string>;
}

/**
 * What a call is worth on average in chips, if the betting ended there: your share of the part of
 * the pot you can win, minus the call. Folding is worth 0.
 */
export function callValue(view: PlayerView, equity: number): number {
  const me = view.players.find((p) => p.seat === view.seat)!;
  const toCall = Math.min(me.stack, view.currentBet - me.committed);
  const mine = me.total + toCall;
  // Chips above your own total go back to the others or into a side pot you cannot win.
  const pot = view.players.reduce(
    (sum, p) => sum + (p.seat === me.seat ? mine : Math.min(p.total, mine)),
    0,
  );
  return equity * pot - toCall;
}

/** Cost in big blinds of a wrong fold, or of a call where the coach folds; otherwise null. */
function costOf(
  view: PlayerView,
  played: PlayKind,
  coach: PlayKind,
  equity: () => number,
): number | null {
  const value = () => callValue(view, equity()) / view.bigBlind;
  if (played === 'fold') return Math.max(0, value());
  if (played === 'call' && coach === 'fold') return Math.max(0, -value());
  return null;
}

const CHART_KIND: Record<ChartAction, PlayKind> = {
  fold: 'fold',
  call: 'call',
  raise: 'raise',
  allIn: 'raise',
};

function reviewPreflop(
  hand: HandState,
  spot: ReviewHand,
  action: Action,
  index: number,
  pack: RangePack,
): ReviewedDecision | null {
  const view = playerView(hand, SPOT_SEAT);
  const rng = seededRng(
    seedFrom(JSON.stringify([spot.heroCards, spot.actions.slice(0, index), spot.styles])),
  );
  const advice = advise({ view, styles: spot.styles, pack, rng });
  if (!advice) return null;
  const coach = kindOf(advice.play, hand.currentBet);
  const played = kindOf(action, hand.currentBet);
  const accepted = new Set<PlayKind>([coach]);
  // A play the chart uses often enough counts as right in the Preflop trainer, so here too.
  for (const [a, f] of Object.entries(advice.why.chart?.freqs ?? {}) as [ChartAction, number][])
    if (f >= DEFAULT_THRESHOLD) accepted.add(CHART_KIND[a]);
  if (advice.why.ruleId === 'allInCall') {
    const line = Number(advice.reason.values.needPct) / 100 + DEFAULT_DATA.preflop.allIn.callMargin;
    const equity = Number(advice.reason.values.equityPct) / 100;
    if (Math.abs(equity - line) <= POSTFLOP_DRILL.band) accepted.add('fold').add('call');
  }
  const raises = preflopLine(view).raises.length;
  // With no raise yet, a fold or a limp cannot be priced from pot odds alone.
  const priced = raises > 0 && !accepted.has(played);
  const equity = () => {
    const combos = view.players
      .filter((p) => p.seat !== SPOT_SEAT && !p.folded)
      .map((p) =>
        readOpponent(view, p.seat, spot.styles[p.seat] ?? DEFAULT_DATA.reads.default, DEFAULT_DATA),
      )
      // Blinds who have not chosen to play yet will mostly fold.
      .filter((r) => r.preflop !== 'blind')
      .map((r) => r.combos);
    return equityAgainst(spot.heroCards, combos, [], DEFAULT_DATA.preflop.allIn.trials, rng);
  };
  return {
    index,
    street: 'preflop',
    position: positions(hand)[SPOT_SEAT]!,
    facing: raises === 0 ? 'none' : raises === 1 ? 'open' : 'reraise',
    coach,
    rule: advice.why.ruleId,
    accepted: [...accepted],
    played,
    costBb: priced ? costOf(view, played, coach, equity) : null,
  };
}

/**
 * Compare every decision the player made in a hand with the coach. Only the player's own cards
 * and what they could see are used; how the hand ended plays no part.
 */
export function reviewHand(spot: ReviewHand, pack: RangePack): ReviewedDecision[] {
  const out: ReviewedDecision[] = [];
  let hand: HandState;
  try {
    const deck = arrangeDeck(spot.table, { [SPOT_SEAT]: spot.heroCards }, spot.board);
    hand = createHand(spot.table, { deck });
  } catch {
    return out;
  }
  for (const [index, action] of spot.actions.entries()) {
    if (hand.status !== 'betting') break;
    if (hand.toAct === SPOT_SEAT) {
      if (!hand.board.length) {
        const d = reviewPreflop(hand, spot, action, index, pack);
        if (d) out.push(d);
      } else {
        // The same judgement as the Postflop trainer, so a spot is graded alike in both places.
        const judged = judgeSpot(
          {
            id: spot.id,
            source: 'own',
            table: spot.table,
            heroCards: spot.heroCards,
            board: spot.board.slice(0, hand.board.length),
            actions: spot.actions.slice(0, index),
            styles: spot.styles,
          },
          pack,
        );
        if (judged) {
          const bet = hand.currentBet;
          const accepted = [...new Set(judged.accepted.map((a) => kindOf(a, bet)))];
          const coach = accepted[0]!;
          const played = kindOf(action, bet);
          out.push({
            index,
            street: judged.street,
            position: positions(hand)[SPOT_SEAT]!,
            facing: judged.advice.why.facts!.toCall > 0 ? 'bet' : 'none',
            coach,
            rule: judged.advice.why.ruleId,
            accepted,
            played,
            costBb: accepted.includes(played)
              ? null
              : costOf(
                  playerView(hand, SPOT_SEAT),
                  played,
                  coach,
                  () => judged.advice.why.facts!.equity,
                ),
          });
        }
      }
    }
    const res = applyAction(hand, action);
    if (!res.ok) break;
    hand = res.state;
  }
  return out;
}
