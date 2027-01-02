import { create } from 'zustand';
import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  replaySource,
  createTable,
  generateSeed,
  handHistory,
  legalActions,
  nextHand as nextHandConfig,
  playerView,
  randomInt,
  recordHand,
  seededRng,
  type HandConfig,
  type HandState,
  type TableState,
} from '@pokermate/engine';
import {
  db,
  SCHEMA_VERSION,
  type CurrentGame,
  type HandMeta,
  type SessionRecord,
} from '../db/database';
import {
  confidenceFor,
  drawForm,
  isSlip,
  NO_WINS,
  thinkingTime,
  thoughtFor,
  tiltAfterHand,
  tiltFor,
  winsAfterHand,
  type Wins,
} from '@pokermate/bots';
import { defaultRunner, type BotRunner } from './botRunner';
import { decisionSeed } from './seeds';
import {
  BIG_BLIND,
  HERO_SEAT,
  normalizeSetup,
  pickBotNames,
  defaultSetup,
  SMALL_BLIND,
  resolveBots,
  type PlaySetup,
} from './setup';
import type { StoredHand } from './summary';
import { addCounts, EMPTY_COUNTS, handCounts, positionOf, type StatCounts } from '@pokermate/stats';
import { encodeAdvice, heroAdvice } from '../coach/advice';
import { useCoachSettings } from '../coach/settings';
import { newId } from '../lib/newId';

export { HERO_SEAT };

export interface GameDeps {
  runner: BotRunner;
  wait: (ms: number) => Promise<void>;
  uuid: () => string;
  now: () => string;
  /** New 32-hex seeds for decks, bot decisions and the random bot mix. */
  seed: () => string;
}

const defaultDeps = (): GameDeps => ({
  runner: defaultRunner(),
  wait: (ms) => (ms <= 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms))),
  uuid: () => newId(),
  now: () => new Date().toISOString(),
  seed: generateSeed,
});

let deps: GameDeps | null = null;
function getDeps(): GameDeps {
  deps ??= defaultDeps();
  return deps;
}
export function setGameDeps(next: Partial<GameDeps>): void {
  deps = { ...getDeps(), ...next };
}

export type GameStatus = 'idle' | 'playing' | 'ended';

export interface GameState {
  status: GameStatus;
  session: SessionRecord | null;
  table: TableState | null;
  hand: HandState | null;
  handMeta: HandMeta | null;
  lastHandId: string | null;
  fastForward: boolean;
  botThinking: boolean;
  /** Hands of tilt each bot seat has left after a big loss (data/bots/human.json). */
  botTilt: Record<number, number>;
  /** Each bot seat's winning run and confidence (data/bots/human.json). */
  botWins: Record<number, Wins>;
  /** The bot seat taking a long think right now, if any. */
  botTank: number | null;
  error: string | null;
  /** Hero's running result this session (replays excluded). */
  sessionStats: { hands: number; net: number; counts: StatCounts };

  startSession: (setup: PlaySetup) => Promise<void>;
  /** Practise a stored hand from the hero's decision after `step` actions, with the same cards. */
  playFromHere: (hand: StoredHand, step: number) => Promise<boolean>;
  resume: () => Promise<boolean>;
  act: (action: Action) => Promise<void>;
  nextHand: () => Promise<void>;
  replayDeal: () => Promise<void>;
  toggleFlag: () => Promise<void>;
  setFastForward: (on: boolean) => void;
  endSession: () => Promise<string | null>;
  reset: () => void;
}

const initial = {
  status: 'idle' as GameStatus,
  session: null,
  table: null,
  hand: null,
  handMeta: null,
  lastHandId: null,
  fastForward: false,
  botThinking: false,
  botTilt: {} as Record<number, number>,
  botWins: {} as Record<number, Wins>,
  botTank: null as number | null,
  error: null,
  sessionStats: { hands: 0, net: 0, counts: EMPTY_COUNTS },
};

/** Guards against two bot loops running at once. */
let loopToken = 0;

export const useGame = create<GameState>()((set, get) => {
  async function save(): Promise<void> {
    const { session, table, hand, handMeta, lastHandId } = get();
    if (!session || !table) return;
    const current: CurrentGame = {
      id: 'current',
      schemaVersion: SCHEMA_VERSION,
      sessionId: session.id,
      table,
      hand,
      handMeta,
      lastHandId,
      updatedAt: getDeps().now(),
    };
    await db().current.put(current);
  }

  function storedHand(hand: HandState, meta: HandMeta): StoredHand {
    const history = handHistory(hand);
    return {
      ...history,
      flagged: meta.flagged,
      flaggedKey: meta.flagged ? 1 : 0,
      tags: meta.isReplay ? [meta.practiceKind === 'playFromHere' ? 'practice' : 'replay'] : [],
      heroSeat: HERO_SEAT,
      isReplay: meta.isReplay,
      heroPosition: positionOf(history, HERO_SEAT),
      ...(meta.isReplay ? { practiceKind: meta.practiceKind ?? 'replay' } : {}),
      ...(meta.coachAdvice ? { coachAdvice: meta.coachAdvice } : {}),
      ...(meta.coachModes ? { coachModes: meta.coachModes } : {}),
    };
  }

  /** Called when the hand in `get().hand` has just finished. */
  async function finishHand(): Promise<void> {
    const { hand, handMeta, table, session } = get();
    if (!hand || !handMeta || !table || !session || hand.status !== 'complete') return;
    const stored = storedHand(hand, handMeta);
    let nextTable = table;
    let lastHandId = get().lastHandId;
    if (!handMeta.isReplay) {
      nextTable = recordHand(table, { buttonSeat: hand.buttonSeat, netResult: stored.netResult });
      const tilt = { ...get().botTilt };
      const wins = { ...get().botWins };
      for (const p of hand.players) {
        if (p.seat === HERO_SEAT) continue;
        const net = stored.netResult[p.seat] ?? 0;
        tilt[p.seat] = tiltAfterHand(tilt[p.seat] ?? 0, net, hand.bigBlind);
        wins[p.seat] = winsAfterHand(wins[p.seat] ?? NO_WINS, net, hand.bigBlind);
      }
      set({ botTilt: tilt, botWins: wins });
      lastHandId = stored.id;
      const { hands, net, counts } = get().sessionStats;
      set({
        sessionStats: {
          hands: hands + 1,
          net: net + (stored.netResult[HERO_SEAT] ?? 0),
          counts: addCounts(counts, handCounts(stored, HERO_SEAT)),
        },
      });
    }
    set({ table: nextTable, lastHandId });
    await db().transaction('rw', db().hands, db().current, async () => {
      await db().hands.put(stored);
      await save();
    });
  }

  /** Let bots act until it is the hero's turn or the hand ends. */
  async function runBots(): Promise<void> {
    const token = ++loopToken;
    const d = getDeps();
    for (;;) {
      const { hand, handMeta, session } = get();
      if (token !== loopToken || !hand || !handMeta || !session) return;
      if (hand.status === 'complete') {
        set({ botThinking: false, fastForward: false });
        return;
      }
      const seat = hand.toAct!;
      if (seat === HERO_SEAT) {
        set({ botThinking: false, fastForward: false });
        return;
      }
      set({ botThinking: true });
      const legal = legalActions(hand)!;
      const view = playerView(hand, seat);
      const profileId =
        hand.config.seats.find((x) => x.seat === seat)?.botProfileId ?? session.botProfiles[seat]!;
      const seed = decisionSeed(handMeta.botSeed, hand.actions.length);
      // A second stream from the same seed, so moods and thinking time never change the cards' luck.
      const human = seededRng(decisionSeed(seed, 7919));
      const form = session.botForm?.[seat] ?? 'normal';
      const mood = {
        form,
        confidence: confidenceFor(profileId, get().botWins[seat]?.handsLeft ?? 0),
        tilt: tiltFor(profileId, get().botTilt[seat] ?? 0),
        slip: isSlip(randomInt(human, 1_000_000) / 1_000_000, session.setup.difficulty, form),
      };
      let action: Action;
      try {
        action = await d.runner.decide({
          profileId,
          difficulty: session.setup.difficulty,
          view,
          legal,
          seed,
          mood,
        });
      } catch (err) {
        set({ error: err instanceof Error ? err.message : String(err), botThinking: false });
        return;
      }
      if (token !== loopToken || get().hand !== hand) return;
      if (!get().fastForward) {
        // Quick folds, longer thinks on big decisions, and now and then a long pause.
        const think = thinkingTime(
          thoughtFor(action, legal, view),
          session.setup.botDelayMs,
          human,
        );
        if (think.tank) set({ botTank: seat });
        await d.wait(think.ms);
        if (think.tank) set({ botTank: null });
        if (token !== loopToken || get().hand !== hand) return;
      }
      const r = applyAction(hand, action, seat);
      if (!r.ok) {
        set({ error: r.error.message, botThinking: false });
        return;
      }
      set({ hand: r.state });
      if (r.state.status === 'complete') await finishHand();
      else await save();
    }
  }

  async function deal(config: HandConfig, seed: string, isReplay: boolean): Promise<void> {
    const d = getDeps();
    const { session } = get();
    if (!session) return;
    const meta: HandMeta = { id: d.uuid(), botSeed: d.seed(), flagged: false, isReplay };
    const hand = createHand(
      { ...config, meta: { id: meta.id, sessionId: session.id, mode: 'bots', startedAt: d.now() } },
      { seed },
    );
    set({ hand, handMeta: meta, error: null });
    if (hand.status === 'complete') await finishHand();
    else await save();
    await runBots();
  }

  /** Start a new session record and table. Reuses bot styles and names when reopening an old session's table. */
  async function openSession(setup: PlaySetup, from?: SessionRecord): Promise<void> {
    const d = getDeps();
    const rng = seededRng(d.seed());
    const profiles = from
      ? Array.from({ length: setup.tableSize - 1 }, (_, i) => from.botProfiles[i + 1] ?? 'regular')
      : resolveBots(setup, rng);
    const fresh = pickBotNames(profiles.length, rng);
    const names = profiles.map((_, i) => from?.botNames?.[i + 1] ?? fresh[i]!);
    // Reopened tables keep their bots' form; sessions from before form existed play a normal day.
    const form = from
      ? from.botForm
      : Object.fromEntries(profiles.map((_, i) => [i + 1, drawForm(rng)]));
    const stack = setup.stackBb * BIG_BLIND;
    const session: SessionRecord = {
      schemaVersion: SCHEMA_VERSION,
      id: d.uuid(),
      startedAt: d.now(),
      endedAt: null,
      setup,
      heroSeat: HERO_SEAT,
      botProfiles: Object.fromEntries(profiles.map((p, i) => [i + 1, p])),
      botNames: Object.fromEntries(names.map((n, i) => [i + 1, n])),
      ...(form ? { botForm: form } : {}),
    };
    const table = createTable({
      tableSize: setup.tableSize,
      firstButton: setup.tableSize - 1,
      smallBlind: SMALL_BLIND,
      bigBlind: BIG_BLIND,
      bustRule: 'refill',
      refillStack: stack,
      players: [
        { seat: HERO_SEAT, name: 'hero', stack, isHero: true },
        ...profiles.map((p, i) => ({ seat: i + 1, name: names[i]!, stack, botProfileId: p })),
      ],
    });
    loopToken++;
    set({ ...initial, status: 'playing', session, table });
    await db().sessions.put(session);
  }

  return {
    ...initial,

    async startSession(raw) {
      await openSession(normalizeSetup(raw));
      await get().nextHand();
    },

    async playFromHere(source, step) {
      const d = getDeps();
      const { hand, session } = get();
      if (hand && hand.status !== 'complete') return false;
      // Practise inside the hand's own session when it is the one in play; otherwise reopen its table.
      if (!session || session.id !== source.sessionId || get().status !== 'playing') {
        if (session && get().status === 'playing') await get().endSession();
        const original = await db().sessions.get(source.sessionId);
        await openSession(
          original ? normalizeSetup(original.setup) : normalizeSetup(defaultSetup()),
          original,
        );
      }
      const { config, source: deck } = replaySource(source);
      const meta: HandMeta = {
        id: d.uuid(),
        botSeed: d.seed(),
        flagged: false,
        isReplay: true,
        practiceKind: 'playFromHere',
      };
      let state = createHand(
        {
          ...config,
          meta: { id: meta.id, sessionId: get().session!.id, mode: 'bots', startedAt: d.now() },
        },
        deck,
      );
      for (const a of source.actions.slice(0, step)) {
        const r = applyAction(state, a.action, a.seat);
        if (!r.ok) return false;
        state = r.state;
      }
      if (state.status !== 'betting' || state.toAct !== HERO_SEAT) return false;
      loopToken++;
      set({ hand: state, handMeta: meta, error: null, status: 'playing' });
      await save();
      await runBots();
      return true;
    },

    async resume() {
      const current = await db().current.get('current');
      if (!current) return false;
      const session = await db().sessions.get(current.sessionId);
      if (!session || session.endedAt) return false;
      const played = (await db().hands.where('sessionId').equals(session.id).toArray()).filter(
        (h) => !h.isReplay,
      );
      set({
        ...initial,
        sessionStats: {
          hands: played.length,
          net: played.reduce((a, h) => a + (h.netResult[h.heroSeat] ?? 0), 0),
          counts: played.reduce((a, h) => addCounts(a, handCounts(h, h.heroSeat)), EMPTY_COUNTS),
        },
        status: 'playing',
        session,
        table: current.table,
        hand: current.hand,
        handMeta: current.handMeta,
        lastHandId: current.lastHandId,
      });
      void runBots();
      return true;
    },

    async act(action) {
      const { hand, session, handMeta } = get();
      if (!hand || hand.toAct !== HERO_SEAT) return;
      const r = applyAction(hand, action, HERO_SEAT);
      if (!r.ok) {
        set({ error: r.error.message });
        return;
      }
      // Keep the coach's suggestion for this decision with the hand (for review and the summary).
      const advice = session ? heroAdvice(hand, session.botProfiles) : null;
      const seq = r.state.actions.at(-1)?.seq;
      const meta =
        advice && handMeta && seq !== undefined
          ? {
              ...handMeta,
              coachAdvice: { ...handMeta.coachAdvice, [seq]: encodeAdvice(advice) },
              coachModes: { ...handMeta.coachModes, [seq]: useCoachSettings.getState().mode },
            }
          : handMeta;
      set({ hand: r.state, handMeta: meta, error: null });
      if (r.state.status === 'complete') await finishHand();
      else await save();
      await runBots();
    },

    async nextHand() {
      const { session, hand } = get();
      let table = get().table;
      if (!session || !table || (hand && hand.status !== 'complete')) return;
      const startStack = session.setup.stackBb * BIG_BLIND;
      const hero = table.players.find((p) => p.seat === HERO_SEAT);
      if (session.setup.autoTopUp && hero && hero.stack < startStack) {
        table = {
          ...table,
          players: table.players.map((p) =>
            p.seat === HERO_SEAT ? { ...p, stack: startStack, status: 'active' as const } : p,
          ),
        };
      }
      const next = nextHandConfig(table);
      const heroIn = next?.config.seats.some((s) => s.seat === HERO_SEAT);
      if (!next || !heroIn) {
        set({ table });
        await get().endSession();
        return;
      }
      set({ table: next.table });
      await deal(next.config, getDeps().seed(), false);
    },

    async replayDeal() {
      const { lastHandId, hand } = get();
      if (!lastHandId || (hand && hand.status !== 'complete')) return;
      const last = await db().hands.get(lastHandId);
      if (!last) return;
      const config: HandConfig = {
        tableSize: last.tableSize,
        buttonSeat: last.buttonSeat,
        seats: last.seats,
        smallBlind: last.smallBlind,
        bigBlind: last.bigBlind,
        posts: last.posts.filter((p) => p.kind === 'post').map((p) => p.seat),
      };
      await deal(config, last.seed, true);
    },

    async toggleFlag() {
      const { handMeta, hand } = get();
      if (!handMeta || !hand) return;
      const meta = { ...handMeta, flagged: !handMeta.flagged };
      set({ handMeta: meta });
      if (hand.status === 'complete') {
        await db().hands.update(meta.id, {
          flagged: meta.flagged,
          flaggedKey: meta.flagged ? 1 : 0,
        });
      }
      await save();
    },

    setFastForward(on) {
      set({ fastForward: on });
    },

    async endSession() {
      const { session } = get();
      if (!session) return null;
      loopToken++;
      const ended = { ...session, endedAt: getDeps().now() };
      await db().sessions.put(ended);
      await db().current.delete('current');
      set({ ...initial, status: 'ended', session: ended });
      return ended.id;
    },

    reset() {
      loopToken++;
      set({ ...initial });
    },
  };
});

/**
 * Start a session and resolve as soon as the first hand is dealt, so the table opens at once and
 * the player sees the deal and the bots' first actions. (`startSession` itself waits for the bots.)
 */
export function dealFirstHand(setup: PlaySetup): Promise<void> {
  const before = useGame.getState().hand;
  return new Promise((resolve, reject) => {
    const stop = useGame.subscribe((s) => {
      if (!s.hand || s.hand === before) return;
      stop();
      resolve();
    });
    useGame.getState().startSession(setup).then(resolve, reject).finally(stop);
  });
}
