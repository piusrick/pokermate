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
- Dev server: `pnpm dev` (web app at http://localhost:5173); for private rooms also run `pnpm dev:rooms` (room server on port 8080, `/ws` is passed on to it)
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
  - Only the language in use is loaded (`src/i18n.ts`: `loadBundle`, `switchLanguage`); unit tests use every bundle from `src/allLocales.ts`. Mainland terms banned in Traditional Chinese are listed in `data/locales/tw-terms.json`.
  - `src/app` layout, sidebar and the equity calculator pop-up (`EquityPopup.tsx`; at the bot table it opens `src/table/TableCalculator.tsx`); `src/screens` Home, PlaySetup, TableScreen, SessionSummary, History, Replayer, Stats, DrillsHub, PreflopDrill, PostflopDrill, OddsDrill, RangeEditor, EquityCalculator, SpotAnalyser, Settings, About, FirstRun, Rooms (all but Home load on demand); `src/table` table components and keyboard shortcuts (`Dealer.tsx` the seated dealer; `moves.ts` which cards and chips cross the table, drawn by `TableView` when `live`, keyframes in `src/styles.css`).
  - `src/settings` preferences store, theme, sounds (Web Audio), backup/import/reset; `src/sw` service worker registration and the "update available" note (production builds only). The built page has a Content Security Policy (`CSP` in `vite.config.ts`).
  - `src/drills` also has the equity calculator runner (`equityCalc.ts`, form in `EquityPanel.tsx`, worker in `src/workers/equity.worker.ts`), the spot analyser (`spot.ts`) and the odds mistakes queue (`mistakes.ts`).
  - Postflop trainer: `src/drills/postflop.ts` (question sources, own-hand spots, saving answers), `postflopRunner.ts` (worker `src/workers/postflop.worker.ts`), `ActionLog.tsx` (shared with the Spot analyser).
  - My leaks: `src/stats/MyLeaks.tsx` (top of Stats), `review.ts` (judges stored hands 20 at a time in `src/workers/review.worker.ts` and caches them), `weakSpots` in `drillStats.ts`. `/history/:id?step=n` opens a hand at a decision.
  - Phones: `phone` and `short` (sideways phone) Tailwind variants in `src/styles.css`, matched by `useCompact()` in `src/table/useCompact.ts`; `src/table/PanelTabs.tsx` turns the side panels into tabs on phones. Phone e2e tests are in `e2e/phone.spec.ts`; room helpers for e2e in `e2e/roomHelpers.ts`.
  - Table look: `src/table/TableSurface.tsx` (rail and felt, CSS only), `Seat.tsx` (picture and plate), `showdown.ts` (hand names, winning cards), `.table-stage` in `src/styles.css` (dark room, same in both themes). `PanelTabs` puts the side panel in the `dark` colours, so panels only need the usual theme tokens.
  - `src/coach` coach panel, advice recording and the coach mode setting; `src/drills` preflop and odds drill logic, the range grid, range packs (`useRangePacks`: the pack the coach uses) and drill deps (`setDrillDeps` in tests).
  - `src/history` filters and export; `src/replayer` replay steps and views; `src/stats` winnings chart, drill accuracy and stats helpers.
  - `src/rooms` private rooms: `store.ts` (Zustand `useRoom`, one WebSocket that resumes by itself; `setRoomDeps` in tests), `socket.ts`, `key.ts` (browser key, active room, rooms I host in localStorage), `NotInRoom.tsx` (closes the calculator and Spot analyser while in a room), `history.ts` (room hands saved as the player's copy, `notRoomHands`), CreateRoom, JoinRoom, HostPanel, RoomChat (text chat; its keys never reach the hand), RoomTable, RunChoice (all-in: once, twice or three times; the boards are drawn by `src/table/RunBoards.tsx`). `HeroSeatContext` in `src/table/format.ts` puts the player's own seat at the bottom.
  - `src/game/store.ts` Zustand game store (runs the engine and bots, saves after every action); `src/game` also has setup, bet presets and summary maths.
  - `src/db` Dexie database (sessions, hands, settings, current, ranges, drillAttempts, reviewQueue, handReviews); `src/workers/bot.worker.ts` runs bot decisions; `src/workers/runner.ts` is the shared job runner for the postflop and review workers.
  - `src/db` schema is version 5 (preferences live in the settings record; `handReviews` is a cache for My leaks, never in a backup).
  - Unit tests use fake-indexeddb (`src/test-setup.ts`) and `freshGame()` / `playHands(n)` from `src/test-utils.tsx`; Playwright tests in `e2e/` (`fixtures.ts` skips the first-run screen unless a test sets `firstRun: true`; `SCREENS` in `helpers.ts` lists every screen). `e2e/rooms.spec.ts` uses a real room server that `playwright.config.ts` starts on port 8099. In the cloud container run them with `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium E2E_CHROMIUM_ONLY=1` and stop any old `vite preview` on port 4173 first.
- `apps/server`: the room server (Node.js). `Room` (`src/room.ts`) runs one private room with the engine: join requests, seats, dealing from the secure random source, timers and time chips, rebuys up to the chip leader's stack (`maxRebuy`), host controls, results in big blinds. `RoomManager` (`src/manager.ts`) handles create/join/resume, wrong-code limits and idle close; `RoomStore` (`src/store.ts`) is SQLite (rooms, nicknames, hands; daily clean-up and backup); `src/server.ts` serves `/health` and the WebSocket at `/ws`. `pnpm --filter @pokermate/server build` bundles `dist/main.js`. Tests use `test/harness.ts` (fake clock, fake connections, a leak check on every message); the 1,000-hand simulation is `test/sim.slow.test.ts`.
- `deploy/`: Dockerfile (targets `server` and `web`), Caddyfile, docker-compose.yml, `.env.example`; steps in `docs/DEPLOY.md`.
- `packages/protocol`: messages between browsers and the room server (`parseClientMsg` checks everything a browser sends), room codes, room settings (`data/rooms/defaults.json`), emoji (`data/rooms/emoji.json`), chat (`cleanChat`, limits in `chat.ts`) and `historyForSeat` (a player's copy of a room hand: own cards and shown cards only).
- `packages/trainer`: 13 x 13 range grid, range text format (`AA,AKs,KQo:0.5,T9s-65s`), range packs (`validatePack`, JSON in and out), preflop deal weighting and grading (25% threshold), drill modes, spaced repetition, range editing (`paintCell`, `applyActionRange`), odds drills (`countOuts`, `oddsQuestion`, `gradeOdds`).
- `packages/coach`: the virtual coach. `advise({ view, styles, pack, rng })` gives reference advice from the hero's `PlayerView` only: preflop from the range pack, postflop from equity against style-based reads and the ordered rules in `data/coach/*.json`, including bluffs judged by fold chance per style.
- `packages/coach/src/postflopDrill.ts`: postflop trainer spots: `dealSpot` (fresh deals), `judgeSpot` (the accepted plays; close spots accept more than one), `gradePostflop`, `validateSpots`. Settings in `data/postflop/drill.json`, set spots with answers and explanations in `data/postflop/spots.json`.
- `packages/coach/src/review.ts`: `reviewHand` compares each of the player's decisions in a stored hand with the coach and prices wrong calls and folds (`callValue`).
- `data/ranges/starter-6max-100bb.json` is the editable starter pack; `data/coach/` holds the coach's reads, sizes and rules.
- `packages/stats`: My leaks (`myLeaks` in `decisions.ts`, leak types in `data/stats/leak-types.json`); leak finder (`findLeaks` against `data/stats/targets.json`, placeholder targets) and the luck-adjusted all-in line (`luckLine`); per-hand stat counts (VPIP, PFR, 3-bet, c-bet, steal, check-raise, showdown, aggression), totals by position, the running winnings line. Test `manual20.test.ts` checks 20 hand-counted hands.
- `packages/shared`: types and utilities used by more than one package (poker types, `chipsToBb`, `cleanNickname`).
- `packages/equity`: exact and Monte Carlo equity, hand vs hand and hand vs range; `calculator.ts` for 2 to 6 players, hands or ranges (exact up to 2,000,000 deals).
- `packages/bots`: bot profiles (from `data/bots/*.json`), preflop and postflop decisions, difficulty; `human.ts` adds thinking time, slips, tilt, form today (one draw per session, hidden, `botForm` in the session record) and confidence after a winning run from `data/bots/human.json` (`decide(view, legal, rng, mood?)`). Bots only ever see a `PlayerView`.
- `packages/engine`: pure TypeScript rules engine. `createHand(config, source)` and `applyAction(state, action, seat?)` return new states (never mutate); `chooseRuns(state, runs)` finishes an all-in hand that waits (`runChoice`, rooms only) for once, twice or three times; `legalActions`, `playerView`, `handHistory`, `timeoutAction`; `replaySteps`/`replaySource` rebuild stored hands; `toPokerStarsText` export; `arrangeDeck` builds a deck that deals chosen cards; 7-card evaluator; table rules in `table.ts`. Tests in `packages/engine/test`, slow ones named `*.slow.test.ts`.
- Other packages and apps from the spec's tree are created in the milestone that first needs them.

## Conventions

- TypeScript `strict` everywhere.
- Engine amounts are integer chips; no floating-point money in the engine. Bot games use 150/300 blinds (30,000 chips = 100bb) and show chips by default, with a big-blind display option.
- Licences: prefer MIT, BSD or Apache-2.0; no GPL code in anything shipped.
- Dates in docs: DD/MM/YYYY.
- Traditional Chinese uses Taiwan wording.
- Every new interface string goes into all three locale files; `apps/web/src/locales.test.ts` fails if keys differ.
