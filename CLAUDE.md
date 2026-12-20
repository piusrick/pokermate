# CLAUDE.md

Working rules for Claude Code on PokerMate, a play-money No-Limit Hold'em practice app. The full specification is in `docs/SPEC.md`; decisions made during the build are in `docs/DECISIONS.md`.

## Working rules

1. Read `docs/SPEC.md` at the start of every session. Work on one milestone at a time, in order.
2. Before coding a milestone, post a short plan: files to create, tests to write, open questions. Wait for the owner's OK.
3. Engine work is test-first: write the failing test, then the code.
4. Packages under `packages/` never import React, browser APIs, server code or storage code.
5. Keep strategy and coach data (ranges, bot profiles, coach rules, targets) in `data/` as JSON; never hard-code it.
6. Keep all interface text in `locales/`, in English, Simplified Chinese and Traditional Chinese; never hard-code a label.
7. Ask before adding any dependency not in the stack table, and state its licence.
8. Record every non-trivial choice in `docs/DECISIONS.md`: date, decision, reason, alternatives.
9. Never add payments, purchasable items, money values, debt or settle-up records, ads, analytics, tracking, paid third-party APIs or links to real-money poker sites.
10. In private rooms the server decides everything. Never send a player another player's hole cards before showdown, and never let the coach run in a room.
11. Run lint, type-check and all tests before saying a task is finished, and report the results.
12. Commit in small steps with clear messages; one branch per milestone, merged after owner review.
13. At the end of each milestone, give a short summary: what was built, how to run it, test results, known gaps.

## Commands

Needs Node.js 22.12 or later (CI uses Node 26, see `.nvmrc`) and pnpm 12 (`npm install -g pnpm@12`).

- Install: `pnpm install`
- Dev server: `pnpm dev` (web app at http://localhost:5173)
- Build: `pnpm build`
- Lint: `pnpm lint`
- Type-check: `pnpm typecheck`
- Test: `pnpm test` (watch mode: `pnpm test:watch`; coverage: `pnpm coverage`, which enforces 90% engine lines and branches)
- Slow engine tests: `pnpm test:slow` (full Hold'em enumeration, 100,000 random hands, shuffle uniformity, evaluator speed report; about 2 minutes)
- End-to-end: `pnpm e2e` (Playwright on a production build, Chromium and WebKit; first run `pnpm --filter @pokermate/web exec playwright install chromium webkit`. Set `E2E_CHROMIUM_ONLY=1` to skip WebKit, `PW_CHROMIUM_PATH` to use an installed Chromium)
- Format: `pnpm format` (check only: `pnpm format:check`)
- Dependency audit: `pnpm audit --audit-level high`

Before saying a task is finished, run `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test` and report the results.

## Layout

- `apps/web`: React + Vite app. Translations come from `locales/<lng>/common.json` (`en`, `zh-Hans`, `zh-Hant`).
  - `src/app` layout and sidebar; `src/screens` Home, PlaySetup, TableScreen, SessionSummary, History, Replayer, Stats, DrillsHub, PreflopDrill, OddsDrill, RangeEditor, ComingSoon; `src/table` table components and keyboard shortcuts.
  - `src/coach` coach panel, advice recording and the coach mode setting; `src/drills` preflop and odds drill logic, the range grid, range packs (`useRangePacks`: the pack the coach uses) and drill deps (`setDrillDeps` in tests).
  - `src/history` filters and export; `src/replayer` replay steps and views; `src/stats` winnings chart, drill accuracy and stats helpers.
  - `src/game/store.ts` Zustand game store (runs the engine and bots, saves after every action); `src/game` also has setup, bet presets and summary maths.
  - `src/db` Dexie database (sessions, hands, settings, current, ranges, drillAttempts, reviewQueue); `src/workers/bot.worker.ts` runs bot decisions.
  - Unit tests use fake-indexeddb (`src/test-setup.ts`) and `freshGame()` / `playHands(n)` from `src/test-utils.tsx`; Playwright tests in `e2e/`.
- `packages/trainer`: 13 x 13 range grid, range text format (`AA,AKs,KQo:0.5,T9s-65s`), range packs (`validatePack`, JSON in and out), preflop deal weighting and grading (25% threshold), drill modes, spaced repetition, range editing (`paintCell`, `applyActionRange`), odds drills (`countOuts`, `oddsQuestion`, `gradeOdds`).
- `packages/coach`: the virtual coach. `advise({ view, styles, pack, rng })` gives reference advice from the hero's `PlayerView` only: preflop from the range pack, postflop from equity against style-based reads and the ordered rules in `data/coach/*.json`.
- `data/ranges/starter-6max-100bb.json` is the editable starter pack; `data/coach/` holds the coach's reads, sizes and rules.
- `packages/stats`: per-hand stat counts (VPIP, PFR, 3-bet, c-bet, steal, check-raise, showdown, aggression), totals by position, the running winnings line. Test `manual20.test.ts` checks 20 hand-counted hands.
- `packages/shared`: types and utilities used by more than one package (poker types, `chipsToBb`).
- `packages/equity`: exact and Monte Carlo equity, hand vs hand and hand vs range.
- `packages/bots`: bot profiles (from `data/bots/*.json`), preflop and postflop decisions, difficulty. Bots only ever see a `PlayerView`.
- `packages/engine`: pure TypeScript rules engine. `createHand(config, source)` and `applyAction(state, action, seat?)` return new states (never mutate); `legalActions`, `playerView`, `handHistory`, `timeoutAction`; `replaySteps`/`replaySource` rebuild stored hands; `toPokerStarsText` export; 7-card evaluator; table rules in `table.ts`. Tests in `packages/engine/test`, slow ones named `*.slow.test.ts`.
- Other packages and apps from the spec's tree are created in the milestone that first needs them.

## Conventions

- TypeScript `strict` everywhere.
- Engine amounts are integer chips; no floating-point money in the engine. Bot games use 150/300 blinds (30,000 chips = 100bb) and show chips by default, with a big-blind display option.
- Licences: prefer MIT, BSD or Apache-2.0; no GPL code in anything shipped.
- Dates in docs: DD/MM/YYYY.
- Traditional Chinese uses Taiwan wording.
- Every new interface string goes into all three locale files; `apps/web/src/locales.test.ts` fails if keys differ.
