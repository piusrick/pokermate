import { create } from 'zustand';
import type { Action } from '@pokermate/shared';
import {
  applyAction,
  createHand,
  createTable,
  generateSeed,
  handHistory,
  legalActions,
  nextHand as nextHandConfig,
  playerView,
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
import { defaultRunner, type BotRunner } from './botRunner';
import { decisionSeed } from './seeds';
import {
  BIG_BLIND,
  HERO_SEAT,
  normalizeSetup,
  pickBotNames,
  SMALL_BLIND,
  resolveBots,
  type PlaySetup,
} from './setup';
import type { StoredHand } from './summary';
import { addCounts, EMPTY_COUNTS, handCounts, type StatCounts } from '@pokermate/stats';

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
  uuid: () => crypto.randomUUID(),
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
  error: string | null;
  /** Hero's running result this session (replays excluded). */
  sessionStats: { hands: number; net: number; counts: StatCounts };

  startSession: (setup: PlaySetup) => Promise<void>;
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
      tags: meta.isReplay ? ['replay'] : [],
      heroSeat: HERO_SEAT,
      isReplay: meta.isReplay,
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
      if (!get().fastForward) await d.wait(session.setup.botDelayMs);
      if (token !== loopToken) return;
      const legal = legalActions(hand)!;
      let action: Action;
      try {
        action = await d.runner.decide({
          profileId: session.botProfiles[seat]!,
          difficulty: session.setup.difficulty,
          view: playerView(hand, seat),
          legal,
          seed: decisionSeed(handMeta.botSeed, hand.actions.length),
        });
      } catch (err) {
        set({ error: err instanceof Error ? err.message : String(err), botThinking: false });
        return;
      }
      if (token !== loopToken || get().hand !== hand) return;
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

  return {
    ...initial,

    async startSession(raw) {
      const d = getDeps();
      const setup = normalizeSetup(raw);
      const rng = seededRng(d.seed());
      const profiles = resolveBots(setup, rng);
      const names = pickBotNames(profiles.length, rng);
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
      await get().nextHand();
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
      const { hand } = get();
      if (!hand || hand.toAct !== HERO_SEAT) return;
      const r = applyAction(hand, action, HERO_SEAT);
      if (!r.ok) {
        set({ error: r.error.message });
        return;
      }
      set({ hand: r.state, error: null });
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
