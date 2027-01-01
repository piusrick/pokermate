import type { Action, Position } from '@pokermate/shared';
import { positions, type LegalActions, type PlayerView, type Rng } from '@pokermate/engine';
import { handPercentile } from '@pokermate/bots';
import {
  classOf,
  freqsFor,
  type ChartAction,
  type RangeChart,
  type RangePack,
} from '@pokermate/trainer';
import {
  DEFAULT_DATA,
  styleRead,
  type CoachData,
  type PostflopRule,
  type RuleAction,
} from './data';
import { equityAgainst, foldChance, postflopFacts, type PostflopFacts } from './postflop';
import { readOpponent, type OpponentRead } from './reads';
import { preflopLine, spotKey } from './spot';

export type CoachAction = RuleAction;

/** One suggestion. All wording is by key, so the app shows it in the player's language. */
export interface Advice {
  action: CoachAction;
  /** Chips put in: the bet, the raise-to total, the call or all-in total; null for fold and check. */
  amount: number | null;
  /** The engine action that plays this suggestion. */
  play: Action;
  /** Locale key under `coach.reason` and the values it needs. */
  reason: { key: string; values: Record<string, string | number> };
  why: {
    /** Rule id in `data/coach/*.json`, or "chart". */
    ruleId: string;
    source: 'chart' | 'rule';
    chart?: { id: string; name: string; freqs: Partial<Record<ChartAction, number>>; hand: string };
    /** Hand strength as a share of all starting hands at least as strong (preflop). */
    handTop?: number;
    facts?: PostflopFacts;
    reads: { seat: number; style: string; preflop: string; widthPct: number }[];
  };
  /** Always true: the coach is reference only. */
  referenceOnly: true;
}

export interface CoachContext {
  /** The hero's own view of the hand. The coach never sees other players' hidden cards. */
  view: PlayerView;
  /** The table style shown on each opponent's seat (bot profile id), by seat. */
  styles: Record<number, string>;
  pack: RangePack;
  rng: Rng;
  data?: CoachData;
}

const pctOf = (x: number) => Math.round(x * 1000) / 10;

/** Turn a wanted action into a legal engine action and the amount shown. */
function toPlay(
  legal: LegalActions,
  action: CoachAction,
  to: number,
): { action: CoachAction; amount: number | null; play: Action } {
  const free = legal.canCheck;
  if (action === 'fold' || action === 'check') {
    return free
      ? { action: 'check', amount: null, play: { type: 'check' } }
      : { action: 'fold', amount: null, play: { type: 'fold' } };
  }
  if (action === 'call') {
    if (legal.call)
      return {
        action: 'call',
        amount: legal.call.amount,
        play: { type: 'call', amount: legal.call.amount },
      };
    if (free) return { action: 'check', amount: null, play: { type: 'check' } };
    return {
      action: 'allIn',
      amount: legal.allIn!.to,
      play: { type: 'allIn', to: legal.allIn!.to },
    };
  }
  const range = legal.bet ?? legal.raise;
  if (action !== 'allIn' && range) {
    const amount = Math.min(range.max, Math.max(range.min, Math.round(to)));
    if (!(legal.allIn && amount >= range.max * 0.85)) {
      return legal.bet
        ? { action: 'bet', amount, play: { type: 'bet', amount } }
        : { action: 'raise', amount, play: { type: 'raise', to: amount } };
    }
  }
  if (legal.allIn)
    return { action: 'allIn', amount: legal.allIn.to, play: { type: 'allIn', to: legal.allIn.to } };
  return toPlay(legal, 'call', 0);
}

function mostFrequent(freqs: Partial<Record<ChartAction, number>>): ChartAction {
  let best: ChartAction = 'fold';
  let max = -1;
  for (const [a, f] of Object.entries(freqs) as [ChartAction, number][])
    if (f > max) [best, max] = [a, f];
  return best;
}

function findChart(pack: RangePack, key: ReturnType<typeof spotKey>): RangeChart | undefined {
  if (!key) return undefined;
  return pack.charts.find(
    (c) => c.spot.heroPos === key.heroPos && c.spot.actionBefore === key.actionBefore,
  );
}

function opponentsInHand(view: PlayerView): number[] {
  return view.players.filter((p) => p.seat !== view.seat && !p.folded).map((p) => p.seat);
}

function readsFor(ctx: CoachContext, data: CoachData): OpponentRead[] {
  return opponentsInHand(ctx.view).map((seat) =>
    readOpponent(ctx.view, seat, ctx.styles[seat] ?? data.reads.default, data),
  );
}

const readSummary = (reads: readonly OpponentRead[]) =>
  reads.map((r) => ({
    seat: r.seat,
    style: r.style,
    preflop: r.preflop,
    widthPct: pctOf(r.width),
  }));

function preflopAdvice(ctx: CoachContext, data: CoachData): Advice {
  const { view } = ctx;
  const legal = view.legal!;
  const me = view.players.find((p) => p.seat === view.seat)!;
  const hole = me.holeCards!;
  const hand = classOf(hole[0], hole[1]);
  const top = handPercentile(hole);
  const line = preflopLine(view);
  const pos = positions(view);
  const heroPos = pos[view.seat] as Position;
  const bb = view.bigBlind;
  const sizes = data.preflop.sizes;
  const reads = readsFor(ctx, data);
  const summary = readSummary(reads);
  const chart = findChart(ctx.pack, spotKey(view));
  const base = { referenceOnly: true as const };

  // A big all-in (or a call that puts much of the stack in): call only with enough equity against
  // the raiser's range for their style and bet size, whatever the chart says.
  const allIn = allInCall(ctx, data, reads, line, me);
  if (allIn) return allIn;

  if (chart) {
    const freqs = freqsFor(chart, hand);
    let want: ChartAction = mostFrequent(freqs);
    let ruleId = 'chart';
    const opener = line.raises[0];
    const openerRead =
      opener && opener.seat !== view.seat ? reads.find((r) => r.seat === opener.seat) : undefined;
    // Adjust to the opener's style: defend wider against loose openers, 3-bet tighter against tight ones.
    if (openerRead && line.raises.length === 1) {
      const width = openerRead.preflopWidth;
      if (
        want === 'fold' &&
        width >= data.preflop.looseOpenerWidth &&
        top <= data.preflop.looseOpenerCallTop
      ) {
        want = 'call';
        ruleId = 'looseOpener';
      } else if (
        want === 'raise' &&
        width <= data.preflop.tightOpenerWidth &&
        top > data.preflop.tightOpenerThreeBetTop
      ) {
        want = 'call';
        ruleId = 'tightOpener';
      }
    }
    let to = 0;
    if (want === 'raise' || want === 'allIn') {
      if (line.raises.length === 0)
        to = (heroPos === 'SB' ? sizes.smallBlindOpenBb : sizes.openBb) * bb;
      else if (line.raises.length === 1) {
        const outOfPosition = heroPos === 'SB' || heroPos === 'BB';
        to =
          line.raises[0]!.to *
          (outOfPosition ? sizes.threeBetOutOfPosition : sizes.threeBetInPosition);
      } else to = line.raises[line.raises.length - 1]!.to * sizes.fourBet;
    }
    const played = toPlay(legal, want === 'allIn' ? 'allIn' : want, to);
    const style = openerRead?.style ?? '';
    return {
      ...base,
      ...played,
      reason: {
        key:
          ruleId === 'chart'
            ? opener && opener.seat !== view.seat
              ? 'chartVsRaise'
              : 'chart'
            : ruleId,
        values: {
          chart: chart.name,
          pct: Math.round((freqs[want] ?? 0) * 100),
          seat: opener?.seat ?? -1,
          style,
          widthPct: openerRead ? pctOf(openerRead.preflopWidth) : 0,
          action: played.action,
        },
      },
      why: {
        ruleId,
        source: 'chart',
        chart: { id: chart.id, name: chart.name, freqs, hand },
        handTop: pctOf(top),
        reads: summary,
      },
    };
  }

  // No chart for this spot: simple rules by hand strength.
  const limped = line.raises.length === 0;
  let want: CoachAction;
  let to = 0;
  let ruleId: string;
  if (limped) {
    ruleId = 'limpedPot';
    if (top <= data.preflop.limped.raiseTop) {
      want = 'raise';
      to = (sizes.isoBaseBb + sizes.isoBbPerLimper * line.limpers.length) * bb;
    } else want = top <= data.preflop.limped.callTop ? 'call' : 'fold';
  } else {
    ruleId = 'bigPot';
    want =
      top <= data.preflop.bigPot.allInTop
        ? 'allIn'
        : top <= data.preflop.bigPot.callTop
          ? 'call'
          : 'fold';
  }
  const played = toPlay(legal, want, to);
  return {
    ...base,
    ...played,
    reason: { key: ruleId, values: { handTop: pctOf(top), action: played.action } },
    why: { ruleId, source: 'rule', handTop: pctOf(top), reads: summary },
  };
}

/** Advice for calling a big preflop all-in or near-all-in raise, or null when this is not one. */
function allInCall(
  ctx: CoachContext,
  data: CoachData,
  reads: readonly OpponentRead[],
  line: ReturnType<typeof preflopLine>,
  me: PlayerView['players'][number],
): Advice | null {
  const { view } = ctx;
  const legal = view.legal!;
  const a = data.preflop.allIn;
  const last = line.raises[line.raises.length - 1];
  if (!last || last.seat === view.seat || !legal.call) return null;
  const raiser = reads.find((r) => r.seat === last.seat);
  const toCall = legal.call.amount;
  const committing = toCall >= a.commitShare * (me.stack + me.committed);
  if (!raiser || (raiser.preflop !== 'shove' && !committing)) return null;
  const hole = me.holeCards!;
  const equity = equityAgainst([hole[0], hole[1]], [raiser.combos], [], a.trials, ctx.rng);
  const need = toCall / (view.pot + toCall);
  const want: CoachAction = equity >= need + a.callMargin ? 'call' : 'fold';
  const played = toPlay(legal, want, 0);
  return {
    referenceOnly: true,
    ...played,
    reason: {
      key: 'allInCall',
      values: {
        seat: raiser.seat,
        style: raiser.style,
        widthPct: pctOf(raiser.preflopWidth),
        equityPct: Math.round(equity * 100),
        needPct: Math.round(need * 100),
        action: played.action,
      },
    },
    why: {
      ruleId: 'allInCall',
      source: 'rule',
      handTop: pctOf(handPercentile(hole)),
      reads: readSummary(reads),
    },
  };
}

/** Does a rule's condition hold for these facts? */
export function ruleMatches(
  rule: PostflopRule,
  f: PostflopFacts,
  extra: { preflopAggressor: boolean },
): boolean {
  const w = rule.when;
  const facing = f.toCall > 0;
  const edge = f.equity - 1 / (f.opponents + 1);
  const overOdds = f.potOdds === null ? Infinity : f.equity - f.potOdds;
  if (w.facingBet !== undefined && w.facingBet !== facing) return false;
  if (w.minEdge !== undefined && edge < w.minEdge) return false;
  if (w.minEquity !== undefined && f.equity < w.minEquity) return false;
  if (w.minOverOdds !== undefined && overOdds < w.minOverOdds) return false;
  if (w.minOuts !== undefined && f.outs < w.minOuts) return false;
  if (w.minSpr !== undefined && f.spr < w.minSpr) return false;
  if (w.maxSpr !== undefined && f.spr > w.maxSpr) return false;
  if (w.streets && !w.streets.includes(f.street)) return false;
  if (w.preflopAggressor !== undefined && w.preflopAggressor !== extra.preflopAggressor)
    return false;
  if (w.headsUp !== undefined && w.headsUp !== (f.opponents === 1)) return false;
  if (w.maxEquity !== undefined && f.equity > w.maxEquity) return false;
  if (w.maxOpponents !== undefined && f.opponents > w.maxOpponents) return false;
  if (w.minFoldEdge !== undefined) {
    // A pot-sized share s needs folds s / (1 + s) of the time to break even.
    const size = rule.sizeOf === 'pot' ? (rule.size ?? 0.5) : 0.5;
    if (f.foldChance - size / (1 + size) < w.minFoldEdge) return false;
  }
  return true;
}

interface PostflopSetup {
  reads: OpponentRead[];
  facts: PostflopFacts;
  preflopAggressor: boolean;
}

/** Everything the postflop rules look at, worked out once per decision. */
function postflopSetup(ctx: CoachContext, data: CoachData): PostflopSetup {
  const { view } = ctx;
  const reads = readsFor(ctx, data);
  const facts = postflopFacts(view, reads, data.postflop.trials, ctx.rng);
  facts.foldChance = foldChance(
    view,
    reads,
    (style) => styleRead(data, style).foldToBet,
    data.postflop.foldModel,
  );
  const preflopAggressor = preflopLine(view).raises.at(-1)?.seat === view.seat;
  return { reads, facts, preflopAggressor };
}

/** The first rule that fits, turned into a suggestion. */
function applyRules(ctx: CoachContext, data: CoachData, setup: PostflopSetup): Advice {
  const { view } = ctx;
  const legal = view.legal!;
  const { reads, facts, preflopAggressor } = setup;
  const rule =
    data.postflop.rules.find((r) => ruleMatches(r, facts, { preflopAggressor })) ??
    ({ id: 'checkBehind', when: {}, do: 'check' } satisfies PostflopRule);
  const committed = view.players.find((p) => p.seat === view.seat)!.committed;
  const to =
    rule.sizeOf === 'bet'
      ? view.currentBet * (rule.size ?? 1)
      : committed + facts.pot * (rule.size ?? 0);
  const played = toPlay(legal, rule.do, to);
  // Name the opponent whose action matters most: the last one to bet or raise, else the first still in.
  const lastAggressor = [...view.actions]
    .reverse()
    .find((a) => a.seat !== view.seat && ['bet', 'raise', 'allIn'].includes(a.action.type));
  const main = reads.find((r) => r.seat === lastAggressor?.seat) ?? reads[0];
  return {
    referenceOnly: true,
    ...played,
    reason: {
      key: rule.id,
      values: {
        equity: Math.round(facts.equity * 100),
        potOdds: facts.potOdds === null ? 0 : Math.round(facts.potOdds * 100),
        outs: facts.outs,
        hand: facts.category,
        seat: main?.seat ?? -1,
        style: main?.style ?? '',
        widthPct: main ? pctOf(main.width) : 0,
        opponents: facts.opponents,
        foldPct: Math.round(facts.foldChance * 100),
        needPct: Math.round(((rule.size ?? 0.5) / (1 + (rule.size ?? 0.5))) * 100),
        action: played.action,
      },
    },
    why: { ruleId: rule.id, source: 'rule', facts, reads: readSummary(reads) },
  };
}

/** The coach's suggestion for the hero's decision, or null when it is not the hero's turn. */
export function advise(ctx: CoachContext): Advice | null {
  const { view } = ctx;
  if (view.status !== 'betting' || view.toAct !== view.seat || !view.legal) return null;
  const data = ctx.data ?? DEFAULT_DATA;
  return view.board.length === 0
    ? preflopAdvice(ctx, data)
    : applyRules(ctx, data, postflopSetup(ctx, data));
}

export interface PostflopPlays {
  /** The coach's suggestion at its best estimate of your equity. */
  advice: Advice;
  /**
   * Every play the coach would suggest if your equity were up to `band` higher or lower, the
   * suggestion first. More than one means the spot is close and any of them is fine.
   */
  accepted: Advice[];
  preflopAggressor: boolean;
}

/** The coach's postflop suggestion and, in a close spot, the other plays that are just as good. */
export function postflopPlays(ctx: CoachContext, band: number): PostflopPlays | null {
  const { view } = ctx;
  if (view.status !== 'betting' || view.toAct !== view.seat || !view.legal || !view.board.length)
    return null;
  const data = ctx.data ?? DEFAULT_DATA;
  const setup = postflopSetup(ctx, data);
  const at = (shift: number) =>
    applyRules(ctx, data, {
      ...setup,
      facts: { ...setup.facts, equity: Math.min(1, Math.max(0, setup.facts.equity + shift)) },
    });
  const accepted = [at(0)];
  // Every rule line inside the band changes the answer somewhere between its ends.
  const STEPS = 6;
  for (let i = -STEPS; i <= STEPS; i++) {
    const a = at((band * i) / STEPS);
    if (!accepted.some((x) => x.action === a.action && x.amount === a.amount)) accepted.push(a);
  }
  return { advice: accepted[0]!, accepted, preflopAggressor: setup.preflopAggressor };
}
