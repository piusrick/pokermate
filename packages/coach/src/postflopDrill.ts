import type { Action, Card, Position } from '@pokermate/shared';
import {
  applyAction,
  arrangeDeck,
  createHand,
  generateSeed,
  legalActions,
  playerView,
  positions,
  randomInt,
  seededRng,
  type HandConfig,
  type HandState,
} from '@pokermate/engine';
import { createBot, PROFILE_IDS } from '@pokermate/bots';
import type { RangePack } from '@pokermate/trainer';
import drillJson from '../../../data/postflop/drill.json';
import { advise, postflopPlays, type Advice } from './advice';
import { DEFAULT_DATA } from './data';

/** Postflop trainer settings, from data/postflop/drill.json. */
export type PostflopDrillSettings = Omit<typeof drillJson, 'note'>;
export const POSTFLOP_DRILL: PostflopDrillSettings = drillJson;

/** The player's seat in every trainer spot. */
export const SPOT_SEAT = 0;

export const POSTFLOP_TOPICS = ['facingBet', 'value', 'draws', 'bluffs', 'cbet'] as const;
export type PostflopTopic = (typeof POSTFLOP_TOPICS)[number];
export const POSTFLOP_STREETS = ['flop', 'turn', 'river'] as const;
export type PostflopStreet = (typeof POSTFLOP_STREETS)[number];

/**
 * One postflop decision. It holds only what the player knew: their own cards, the board so far,
 * everyone's actions and the styles shown on the seats.
 */
export interface PostflopSpot {
  id: string;
  source: 'dealt' | 'own' | 'set';
  table: HandConfig;
  heroCards: [Card, Card];
  board: Card[];
  actions: Action[];
  styles: Record<number, string>;
  /** What the player did at the table (own hands only). */
  played?: Action;
}

/** A 32-hex seed from any text (FNV-1a, four lanes), so the same decision always gets the same advice. */
export function seedFrom(text: string): string {
  let out = '';
  for (let lane = 0; lane < 4; lane++) {
    let h = 0x811c9dc5 ^ lane;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
    out += h.toString(16).padStart(8, '0');
  }
  return out;
}

/**
 * Rebuild the hand at the player's decision, or null when the actions do not lead to one. The
 * other players' cards are filler: nobody may read them, and the coach only gets the player's view.
 */
export function spotHand(spot: PostflopSpot): HandState | null {
  let hand: HandState;
  try {
    const deck = arrangeDeck(spot.table, { [SPOT_SEAT]: spot.heroCards }, spot.board);
    hand = createHand(spot.table, { deck });
  } catch {
    return null;
  }
  for (const a of spot.actions) {
    const res = applyAction(hand, a);
    if (!res.ok) return null;
    hand = res.state;
  }
  const ready =
    hand.status === 'betting' &&
    hand.toAct === SPOT_SEAT &&
    hand.board.length >= 3 &&
    hand.board.length === spot.board.length;
  return ready ? hand : null;
}

/** What a spot is about. Topics describe the situation, never the right answer. */
function topicsOf(
  advice: Advice,
  preflopAggressor: boolean,
  settings: PostflopDrillSettings,
): PostflopTopic[] {
  const f = advice.why.facts!;
  const facing = f.toCall > 0;
  const out: PostflopTopic[] = [];
  if (facing) out.push('facingBet');
  if (!facing && f.equity >= 1 / (f.opponents + 1)) out.push('value');
  if (f.flushDraw || f.straightDraw) out.push('draws');
  if (!facing && f.equity <= settings.bluffMaxEquity) out.push('bluffs');
  if (!facing && f.street === 'flop' && preflopAggressor) out.push('cbet');
  return out;
}

export interface JudgedSpot {
  spot: PostflopSpot;
  street: PostflopStreet;
  topics: PostflopTopic[];
  /** The coach's own suggestion and reasons. */
  advice: Advice;
  /** Plays that count as right, the main one first. */
  accepted: Action[];
  /** True when the plays come from data/postflop/spots.json instead of the coach's rules. */
  ownerAnswer: boolean;
}

/** Work out the right plays for a spot; the same spot always gets the same answer. */
export function judgeSpot(
  spot: PostflopSpot,
  pack: RangePack,
  options: { answer?: readonly Action[]; seed?: string; settings?: PostflopDrillSettings } = {},
): JudgedSpot | null {
  const hand = spotHand(spot);
  if (!hand) return null;
  const settings = options.settings ?? POSTFLOP_DRILL;
  const seed =
    options.seed ??
    seedFrom(JSON.stringify([spot.heroCards, spot.board, spot.actions, spot.styles]));
  const plays = postflopPlays(
    {
      view: playerView(hand, SPOT_SEAT),
      styles: spot.styles,
      pack,
      rng: seededRng(seed),
      data: {
        ...DEFAULT_DATA,
        postflop: { ...DEFAULT_DATA.postflop, trials: settings.trials },
      },
    },
    settings.band,
  );
  if (!plays) return null;
  return {
    spot,
    street: hand.street as PostflopStreet,
    topics: topicsOf(plays.advice, plays.preflopAggressor, settings),
    advice: plays.advice,
    accepted: options.answer?.length ? [...options.answer] : plays.accepted.map((a) => a.play),
    ownerAnswer: !!options.answer?.length,
  };
}

const streetTotal = (a: Action): number =>
  a.type === 'bet' ? a.amount : a.type === 'raise' || a.type === 'allIn' ? a.to : 0;

/** Fold, check, call, or bet/raise. An all-in that does not raise the bet is a call. */
function kindOf(a: Action, currentBet: number): 'fold' | 'check' | 'call' | 'raise' {
  if (a.type === 'fold' || a.type === 'check' || a.type === 'call') return a.type;
  return streetTotal(a) <= currentBet ? 'call' : 'raise';
}

/**
 * Grade an answer: right for any accepted play, inaccurate for the right play at the wrong size,
 * otherwise wrong. Null (out of time) is wrong.
 */
export function gradePostflop(
  answer: Action | null,
  accepted: readonly Action[],
  currentBet: number,
  tolerance = POSTFLOP_DRILL.sizeTolerance,
): boolean | 'inaccurate' {
  if (!answer) return false;
  const kind = kindOf(answer, currentBet);
  const same = accepted.filter((a) => kindOf(a, currentBet) === kind);
  if (!same.length) return false;
  if (kind !== 'raise') return true;
  const to = streetTotal(answer);
  return same.some((a) => Math.abs(to - streetTotal(a)) <= streetTotal(a) * tolerance + 1)
    ? true
    : 'inaccurate';
}

export interface DealRequest {
  seed: string;
  topic: PostflopTopic | 'all';
  street: PostflopStreet | 'all';
}

/**
 * Deal a fresh spot: play hands against random bots, with the coach playing for the hero, until
 * the hero has a postflop decision that fits, then stop there. Null if none turns up.
 */
export function dealSpot(
  request: DealRequest,
  pack: RangePack,
  settings: PostflopDrillSettings = POSTFLOP_DRILL,
): PostflopSpot | null {
  const rng = seededRng(request.seed);
  const n = settings.tableSize;
  for (let i = 0; i < settings.maxHands; i++) {
    const styles: Record<number, string> = {};
    for (let seat = 1; seat < n; seat++)
      styles[seat] = PROFILE_IDS[randomInt(rng, PROFILE_IDS.length)]!;
    const stack = settings.stacksBb[randomInt(rng, settings.stacksBb.length)]!;
    const table = spotTable(n, randomInt(rng, n), stack, settings);
    const handSeed = generateSeed(rng);
    let hand = createHand(table, { seed: handSeed });
    const fits: { actions: Action[]; board: Card[] }[] = [];
    while (hand.status === 'betting') {
      const seat = hand.toAct!;
      const view = playerView(hand, seat);
      let action: Action;
      if (seat === SPOT_SEAT) {
        const advice = advise({ view, styles, pack, rng })!;
        action = advice.play;
        if (action.type === 'fold' && !view.board.length) break;
        if (advice.why.facts) {
          const raises = hand.actions.filter(
            (a) =>
              a.street === 'preflop' && (a.action.type === 'raise' || a.action.type === 'allIn'),
          );
          const topics = topicsOf(advice, raises.at(-1)?.seat === SPOT_SEAT, settings);
          if (
            (request.street === 'all' || request.street === advice.why.facts.street) &&
            (request.topic === 'all' || topics.includes(request.topic))
          )
            fits.push({ actions: hand.actions.map((a) => a.action), board: [...hand.board] });
        }
      } else action = createBot(styles[seat]!).decide(view, legalActions(hand)!, rng);
      const res = applyAction(hand, action);
      if (!res.ok) break;
      hand = res.state;
      if (hand.players.find((p) => p.seat === SPOT_SEAT)!.folded) break;
    }
    if (!fits.length) continue;
    const pick = fits[randomInt(rng, fits.length)]!;
    const hole = hand.players.find((p) => p.seat === SPOT_SEAT)!.hole;
    return {
      id: `deal-${handSeed}-${pick.actions.length}`,
      source: 'dealt',
      table,
      heroCards: [hole[0], hole[1]],
      board: pick.board,
      actions: pick.actions,
      styles,
    };
  }
  return null;
}

function spotTable(
  tableSize: number,
  buttonSeat: number,
  stackBb: number,
  settings: Pick<PostflopDrillSettings, 'smallBlind' | 'bigBlind'>,
): HandConfig {
  return {
    tableSize,
    buttonSeat,
    smallBlind: settings.smallBlind,
    bigBlind: settings.bigBlind,
    seats: Array.from({ length: tableSize }, (_, seat) => ({
      seat,
      name: `p${seat}`,
      isHero: seat === SPOT_SEAT,
      stack: Math.round(stackBb * settings.bigBlind),
    })),
  };
}

/** One entry of data/postflop/spots.json. Amounts are in big blinds. */
export interface SetSpotEntry {
  id: string;
  tableSize: number;
  stackBb: number;
  position: Position;
  cards: string;
  board: string;
  /** Style by position; positions left out use the coach's default style. */
  styles?: Record<string, string>;
  /** "CO raise 2.5", "BB call", "BB check", "BTN bet 4", "BB allin". Skipped players fold preflop. */
  actions: string[];
  /** The owner's answer ("bet 4", "check"), best first; the coach's rules decide when left out. */
  answer?: string[];
  /** Why, by language; English is required. */
  why: Record<string, string>;
}

export interface SetSpot {
  spot: PostflopSpot;
  answer?: Action[];
  why: Record<string, string>;
}

const CARD = /^[2-9TJQKA][shdc]$/;

function cardsOf(text: unknown, counts: readonly number[], what: string): Card[] {
  const list = typeof text === 'string' ? text.trim().split(/\s+/) : [];
  if (!counts.includes(list.length) || !list.every((c) => CARD.test(c)))
    throw new Error(`${what} "${String(text)}" is not valid`);
  return list as Card[];
}

/** "bet 4" for the player to act, as a legal engine action. */
function actionOf(hand: HandState, text: string): Action {
  const [verb = '', size] = text.trim().split(/\s+/);
  const legal = legalActions(hand)!;
  const to = Math.round(Number(size) * hand.bigBlind);
  let action: Action | null = null;
  if (verb === 'fold') action = { type: 'fold' };
  else if (verb === 'check') action = { type: 'check' };
  else if (verb === 'call' && legal.call) action = { type: 'call', amount: legal.call.amount };
  else if (verb === 'allin' && legal.allIn) action = { type: 'allIn', to: legal.allIn.to };
  else if (verb === 'bet' && to > 0) action = { type: 'bet', amount: to };
  else if (verb === 'raise' && to > 0) action = { type: 'raise', to };
  const res = action && applyAction(hand, action);
  if (!action || !res?.ok) throw new Error(`"${text}" is not possible there`);
  return action;
}

function parseSetSpot(e: SetSpotEntry, settings: PostflopDrillSettings): SetSpot {
  const cards = cardsOf(e.cards, [2], 'cards');
  const board = cardsOf(e.board, [3, 4, 5], 'board');
  if (new Set([...cards, ...board]).size !== cards.length + board.length)
    throw new Error('the same card appears twice');
  if (!Number.isInteger(e.tableSize) || e.tableSize < 2 || e.tableSize > 10)
    throw new Error('tableSize must be 2 to 10');
  if (typeof e.stackBb !== 'number' || !(e.stackBb >= 5)) throw new Error('stackBb is not valid');
  if (!Array.isArray(e.actions)) throw new Error('actions must be a list');
  if (typeof e.why?.en !== 'string' || !e.why.en.trim())
    throw new Error('why needs an English text');
  let hand: HandState | null = null;
  for (let button = 0; button < e.tableSize && !hand; button++) {
    const table = spotTable(e.tableSize, button, e.stackBb, settings);
    const deck = arrangeDeck(table, { [SPOT_SEAT]: cards }, board);
    const h = createHand(table, { deck });
    if (positions(h)[SPOT_SEAT] === e.position) hand = h;
  }
  if (!hand) throw new Error(`there is no ${String(e.position)} at ${e.tableSize} seats`);
  const table = hand.config;
  const pos = positions(hand);
  const seatOf = new Map(Object.entries(pos).map(([seat, p]) => [p as string, Number(seat)]));
  const styles: Record<number, string> = {};
  for (const p of hand.players)
    if (p.seat !== SPOT_SEAT) styles[p.seat] = DEFAULT_DATA.reads.default;
  for (const [p, style] of Object.entries(e.styles ?? {})) {
    const seat = seatOf.get(p);
    if (seat === undefined) throw new Error(`there is no ${p} at ${e.tableSize} seats`);
    if (!(style in DEFAULT_DATA.reads.styles)) throw new Error(`unknown style "${style}"`);
    styles[seat] = style;
  }
  const actions: Action[] = [];
  for (const line of e.actions) {
    const [who = '', ...rest] = String(line).trim().split(/\s+/);
    const seat = seatOf.get(who);
    if (seat === undefined) throw new Error(`"${line}": there is no ${who} at this table`);
    // Before the flop, players who are not mentioned fold.
    while (hand.status === 'betting' && hand.toAct !== seat && hand.street === 'preflop') {
      const res = applyAction(hand, { type: 'fold' });
      if (!res.ok) break;
      actions.push({ type: 'fold' });
      hand = res.state;
    }
    if (hand.status !== 'betting' || hand.toAct !== seat)
      throw new Error(`"${line}": it is not ${who}'s turn`);
    const action = actionOf(hand, rest.join(' '));
    const res = applyAction(hand, action);
    if (res.ok) hand = res.state;
    actions.push(action);
  }
  const spot: PostflopSpot = {
    id: `set-${e.id}`,
    source: 'set',
    table,
    heroCards: cards as [Card, Card],
    board,
    actions,
    styles,
  };
  const ready = spotHand(spot);
  if (!ready) throw new Error('the actions do not stop at your turn on the last board card');
  const answer = e.answer?.map((a) => actionOf(ready, a));
  return { spot, why: e.why, ...(answer?.length ? { answer } : {}) };
}

/** Check a spots file (data/postflop/spots.json); the error names the problem entry. */
export function validateSpots(
  raw: unknown,
  settings: PostflopDrillSettings = POSTFLOP_DRILL,
): { ok: true; spots: SetSpot[] } | { ok: false; error: string } {
  const f = raw as { schemaVersion?: unknown; spots?: unknown } | null;
  if (typeof f !== 'object' || f === null) return { ok: false, error: 'Not an object' };
  if (f.schemaVersion !== 1) return { ok: false, error: 'schemaVersion must be 1' };
  if (!Array.isArray(f.spots)) return { ok: false, error: 'spots must be a list' };
  const spots: SetSpot[] = [];
  const seen = new Set<string>();
  for (const [i, entry] of (f.spots as SetSpotEntry[]).entries()) {
    const id = entry?.id;
    const where = `Spot ${i + 1}${typeof id === 'string' ? ` (${id})` : ''}`;
    try {
      if (typeof id !== 'string' || !id) throw new Error('id is missing');
      if (seen.has(id)) throw new Error('the id is used twice');
      seen.add(id);
      spots.push(parseSetSpot(entry, settings));
    } catch (e) {
      return { ok: false, error: `${where}: ${e instanceof Error ? e.message : String(e)}` };
    }
  }
  return { ok: true, spots };
}
