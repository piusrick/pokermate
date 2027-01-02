# PokerMate: product and technical specification

Dec 19, 2026 · @Ricky

## Purpose and scope

This is the build brief for **PokerMate**, a play-money No-Limit Texas Hold’em practice app for the owner and a small circle of friends. It is written to be handed to Claude Code, which should read it in full and then build in the order set out in *Delivery milestones*.

**How Claude Code should read this spec**

- **Must** = required for the first usable version (MVP). **Should** = include in MVP if time allows. **Could** = later phase.
- Where the spec is silent, choose the simplest option consistent with it and record the choice in `docs/DECISIONS.md`.
- Save this spec in the repository as `docs/SPEC.md` and update it whenever scope changes.
- The default settings in *Key decisions and assumptions* apply until the owner changes them.

**Scope and limitations.** This is a product and technical brief, not legal advice. The compliance section flags Australian gambling and classification rules at a high level only, as at 19/12/2026; get legal advice before any public or commercial release. Strategy content (starter range charts, bot profile numbers) is placeholder material for the owner to refine, not verified optimal strategy.

## Product vision, users and goals

PokerMate lets a player practise No-Limit Hold’em against configurable bots and short drills, guided by an optional virtual coach, then review every hand to find and fix leaks. Friends can also play each other in private rooms that need a code to enter. No real money is involved at any point.

**Target users**

- **Primary:** the owner, practising alone between live sessions.
- **Secondary:** a small circle of close friends, invited into private rooms by code.
- **Not targeted:** the public. There is no public release, app store listing or matchmaking with strangers.

**Goals (how we will know it works)**

1. Play a complete hand against bots with every rule applied correctly, proven by the engine test suite.
2. Answer 20 preflop drill questions in about 5 minutes, with instant grading and the coach’s explanation for each.
3. Replay any past hand street by street and see session stats immediately after playing.
4. See improvement over time: drill accuracy and key stats by position, week by week.
5. Host a private room where up to 10 friends join with a code and play a full session with no rule errors or dropped games.

**Non-goals (do not build)**

- Real-money play, deposits, prizes, cash-out, or chips that can be bought.
- Public rooms, matchmaking with strangers, or any public release.
- Real-time assistance while the user plays on a real-money poker site (no screen reading, overlays or live advice).
- Paid third-party AI services. The virtual coach runs inside the app at no running cost.
- A full game-theory-optimal (GTO) solver. It is too heavy for this scope; solver outputs may be imported later as data.

## Key decisions and assumptions

The owner confirmed every decision below on 19/12/2026.

| Decision | Decided | Notes |
| --- | --- | --- |
| Platform | Desktop browser first: Chrome, Edge and Safari on Mac, at 1280 px wide and up | Phone layout and app packaging in Phase 2; screens should still not break on a phone |
| Game format | No-Limit Hold’em cash games first: heads-up and 6-max against bots; 2 to 10 players in private rooms | Texas Hold’em only, where every hand is the best 5 cards; no stud or draw games. Tournaments with ICM in Phase 2 |
| Audience | Private: the owner and close friends only | No public release, app store listing or public rooms |
| Multiplayer | Private rooms for up to 10 players; entry needs the room code and the host’s approval | No bots in rooms |
| Room server | The owner’s own server to start | No hosting fee; see *Self-hosting the room server* |
| Language | English, Simplified Chinese and Traditional Chinese at launch, switchable at any time | Each Chinese script has its own translation file, checked by a native reader |
| Coach | Built-in virtual coach in training, on by default, with an off switch | Rule-based and offline; no paid AI service; never available in private rooms |
| Monetisation | None | Chips are play money only |
| Visual style | Clean, simple and fresh, with buttons that are easy to find | See *Design direction* |
| Strategy content | Editable starter range charts labelled “starter, not GTO” | The coach reads these charts; the owner can replace them later |
| Room history | Kept 30 days after a room closes by default; the host can choose up to 90 days | See *Data model* |

**Other assumptions**

- One player per browser profile. Friends type a nickname when joining a room; there is no email sign-up.
- Single-player features work offline after first load; private rooms need an internet connection.
- The room server runs on the owner’s own server at first, so there is no hosting fee.
- Amounts are play-money chips only and display in big blinds by default.

## Feature scope

Version 1 comes in two steps. First, the single-player MVP: engine, bots, range editor, preflop trainer, odds drills, hand history, stats, settings and the virtual coach. Second, private rooms for friends, once the engine has proven itself. Tournaments and a phone layout follow in Phase 2.

| # | Feature | Priority | Phase |
| --- | --- | --- | --- |
| F1 | Game engine | Must | MVP |
| F2 | Play against bots | Must | MVP |
| F3 | Range editor | Must | MVP |
| F4 | Preflop range trainer | Must | MVP |
| F5 | Odds and equity drills | Must | MVP |
| F6 | Hand history and replayer | Must | MVP |
| F7 | Stats (basic Must; leak finder Should) | Must / Should | MVP |
| F8 | Equity calculator | Should | MVP if time |
| F9 | Settings, language and data backup | Must | MVP |
| F10 | Virtual coach | Must | MVP |
| F11 | Private rooms for friends | Must | Version 1, after the MVP |
| F12 | Postflop spot trainer | Could | Phase 2 |
| F13 | Tournaments with ICM | Could | Phase 2 |
| F14 | Phone layout and app packaging | Could | Phase 2 |

### F1 Game engine

A pure TypeScript library with no user-interface code. It deals cards, runs the betting, builds pots, decides the winner and writes a full hand history. The rules it must follow are listed in *Poker rules the engine must implement*.

### F2 Play against bots

- **Must:** heads-up and 6-max tables against bots. **Should:** 9- and 10-max.
- **Must:** starting stack 20bb to 200bb, default 100bb; blinds shown as 0.5bb / 1bb; optional automatic top-up to the starting stack.
- **Must:** choose a bot style per seat, or “random mix” (see *Bot opponents*).
- **Must:** large, clearly labelled action buttons Fold, Check/Call and Bet/Raise, always in the same place at the bottom right, with a slider and preset sizes. Preflop presets: 2x, 2.5x, 3x, 4x, all-in. Postflop presets: 1/3, 1/2, 2/3, pot, all-in.
- **Must:** keyboard shortcuts (F = fold, C = check/call, R = raise, number keys for presets, Enter = confirm, H = coach hint).
- **Must:** bot thinking delay 0 to 2 seconds, plus “fast-forward to my next decision”.
- **Must:** the virtual coach panel (F10), on by default and off with one click.
- **Must:** “Flag for review” button on any hand.
- **Should:** “Replay this deal”: rerun the same shuffled deck to try a different line.
- **Must:** session summary on exit: hands played, net result in bb, bb per 100 hands, flagged hands.

### F3 Range editor

- **Must:** a 13 x 13 starting-hand grid (pairs on the diagonal, suited above, offsuit below).
- **Must:** paint actions onto cells (fold, call, raise, all-in) with a frequency per action, for mixed strategies.
- **Must:** show the number of combinations and the percentage of all hands in the range.
- **Must:** import and export a plain-text format, e.g. `AA,AKs,KQo:0.5,T9s-65s`, and the app’s own JSON.
- **Must:** organise ranges into named packs (e.g. “6-max 100bb starter”), each with a spot list.

### F4 Preflop range trainer

- **Must:** a spot is defined by table size, hero position, stack depth and the action before hero (e.g. “CO opens to 2.5bb, hero on the button, 100bb”).
- **Must:** deal hero a hand for the spot. By default, weight the deal towards borderline hands, since obvious folds teach little; weighting is adjustable.
- **Must:** hero picks an action. A pure-strategy answer is right or wrong. For mixed strategies, an action played at or above the threshold frequency (default 25%) is correct; below it is marked “inaccurate”.
- **Must:** feedback shows the correct action and frequencies, and the range grid with hero’s hand highlighted.
- **Must:** modes: Quick 20, Timed (seconds per question set by user), Endless, and Mistakes Only.
- **Should:** spaced repetition: hands answered wrongly come back sooner until answered right three times.
- **Must:** ship a starter pack for 6-max 100bb: opening ranges by position, responses to an open (3-bet, call, fold) and responses to a 3-bet. Mark it as editable starter data.

### F5 Odds and equity drills

- **Must:** outs counting: hero hand and board shown; user enters the number of clean outs.
- **Must:** pot odds: pot size and bet shown; user enters the equity needed to call, in percent.
- **Must:** equity estimation: hand against hand, or hand against range, on flop or turn; correct within a set tolerance (default 5 percentage points).
- **Should:** rule of 2 and 4 practice, with the exact figure shown next to the shortcut answer.
- **Should:** combinatorics: count the combinations of a holding after card removal (e.g. how many AK combos remain on a K-high board).
- **Must:** timer, streak counter and accuracy score for every drill.

The pot-odds answer is the call amount divided by the final pot if hero calls:

```latex
\text{Equity needed} = \frac{\text{call}}{\text{pot before call} + \text{call}}
```

### F6 Hand history and replayer

- **Must:** save every hand automatically: seats, stacks, all hole cards, every action with amounts, board, pots, winners and the deck seed.
- **Must:** replayer with step forward and back, jump to street, and a “show all cards” toggle.
- **Must:** tags and free-text notes per hand; filters by date, position, result, tag and pot size.
- **Must:** export as JSON. **Should:** export in a PokerStars-style text format so the hands open in other review tools.
- **Should:** “Play from here”: start a new practice hand from any decision point with the same cards.

### F7 Stats and leak finder

- **Must:** per session and lifetime, split by position: hands, net bb, bb/100, VPIP, PFR, 3-bet %, fold to 3-bet %, flop c-bet %, fold to flop c-bet %, went to showdown %, won at showdown %, aggression factor.
- **Must:** drill accuracy by drill type, position and spot.
- **Must:** charts: cumulative bb won over hands; drill accuracy over time.
- **Should:** leak finder: compare each stat with a target range from an editable config file and flag gaps (e.g. “UTG VPIP 24%, target 12% to 16%”). Starter targets are placeholders for the owner to set. A stat is only flagged after 20 real chances.
- **Added (owner’s decision, 01/01/2027):** My leaks: the player’s own repeated mistakes, found by comparing each stored bot-game decision with the coach. It shows how often, an estimated cost for calls and folds, the worst hands, a trend and a matching drill. Close spots, room hands and practice hands are left out.
- **Should:** all-in adjusted results (luck-adjusted bb won).

### F8 Equity calculator

- **Should:** hand against hand, hand against range, and range against range, with an optional board and dead cards.
- **Should:** exact enumeration when the number of run-outs is small enough; Monte Carlo otherwise, showing the iteration count.
- **Should:** run in a Web Worker so the screen never freezes.

### F9 Settings, language and data backup

- **Must:** language: English, Simplified Chinese (简体中文) or Traditional Chinese (繁體中文), chosen at first run and switchable at any time.
- **Must:** four-colour deck option, light or dark theme, animation speed, sound on/off, default stack, bot speed, coach mode.
- **Must:** the nickname used in private rooms.
- **Must:** export all data to one backup file and import it again; reset all data with a confirmation step.

### F10 Virtual coach

The coach gives reference advice during training. It is rule-based, runs inside the app with no internet or paid AI service, and can be switched off at any time.

- **Must:** coach modes: Off; Hint on request (Coach button or H key); Always show; Review after my action (shows whether hero’s choice matched).
- **Must:** default mode is Always show, in both drills and bot tables; the chosen mode is remembered.
- **Must:** preflop advice comes from the loaded range charts: the recommended action, its frequency and the chart it came from.
- **Must:** postflop advice shows the facts behind it: hand category, draws and outs, pot odds needed, estimated equity against the opponent’s likely range, stack-to-pot ratio, and a suggested action from a transparent rule set.
- **Must:** every suggestion is labelled “Reference only”, with a one-line reason and an expandable “Why?” showing the rule used.
- **Must:** the coach is switched off and hidden in private rooms, so games between friends stay fair.
- **Must:** coach rules live in `data/coach/` as JSON, so they can be tuned without code changes; all coach text is available in all three languages.
- **Should:** after each session, the coach lists the hands where hero’s action differed most from its suggestion, with links to the replayer.

### F11 Private rooms for friends

Friends play each other at a shared table with play-money chips only. A room code is the only way in.

- **Must:** a host creates a room and sets table size (2 to 10), blinds, starting stack, action timer (default 30 seconds), time chips per player (default 4), rebuy rule, and how long room hands are kept (30 days by default, up to 90).
- **Must:** the server generates a random 6-character room code (letters and digits, skipping look-alikes such as 0/O and 1/I) and a share link.
- **Must:** friends request to join with the code and a nickname; no email or sign-up. **Should:** an optional room password as a second check.
- **Must:** every join request needs the host’s approval. The host sees the nickname and approves or declines; until then the requester sees only a waiting screen, never the table.
- **Must:** host controls: start, pause, resume and end the game; remove a player; approve rebuys; change blinds between hands.
- **Must:** choose a seat, sit out and come back. A player joining mid-game waits for the big blind, or posts one to play at once (host setting).
- **Must:** a player who runs out of chips may rebuy one or more starting stacks at once, but never for more chips than the chip leader has. One starting stack is always allowed.
- **Must:** action timer with time chips. Each player has 4 for the whole game (host setting); using one on your own turn adds 30 seconds. On timeout the player checks if possible, otherwise folds; two timeouts in a row sit the player out.
- **Must:** when players are all-in with board cards still to come, everyone still in the hand picks how many times to run it: once, twice or three times (15 seconds). Picks are open and can be changed. The same pick from everyone is dealt at once; when time is up the lowest number counts, and no pick means once. Each board decides an equal part of every pot, odd chips going to the earlier boards. Hole cards stay hidden until the boards are dealt.
- **Must:** after a dropped connection, the player returns to the same seat with the same cards, without asking for approval again.
- **Must:** the server deals and runs every hand. Each browser receives only its own hole cards until showdown.
- **Must:** a player’s room hand history holds their own cards and any cards shown at showdown, never other players’ mucked cards.
- **Must:** end-of-game summary of each player’s result in big blinds. No money values, no record of who owes whom, no settle-up feature.
- **Must:** a room closes after 2 hours with no activity (default, host can change).
- **Must:** no bots in private rooms; every seat is a real player.
- **Should:** emoji reactions at the table. **Could:** text chat.

### F12 Postflop spot trainer (Phase 2)

- Curated spots stored as JSON: hero hand, board, both ranges, pot, stacks, action so far, and recommended actions with frequencies and a short explanation.
- Answers come from the owner (set spots) or from the coach's rules, labelled “Reference only” (owner’s decision, 01/01/2027). The app does not compute game-theory-optimal play itself.
- Spots also come from fresh deals against bots and from the player’s own bot-table decisions that differed from the coach.
- Grading works the same way as the preflop trainer.

### F13 Tournaments with ICM (Phase 2)

- Sit-and-go tournaments against bots and in private rooms: blind levels, antes, payout places and final standings, all in play-money chips.
- ICM (Independent Chip Model) values shown in review and by the coach for push-or-fold decisions near the payout places.
- Push-or-fold drills for short stacks.

### F14 Phone layout and app packaging (Phase 2)

- A phone-optimised layout with the table in landscape, then, if wanted, wrap the web build with Capacitor for iOS and Android.

## Screens and user flows

Version 1 has fourteen screens, reached from a left sidebar: Home, Play, Rooms, Drills, History, Stats and Settings. Layouts are designed for a desktop browser first.

| Screen | Purpose | Key elements |
| --- | --- | --- |
| Home | Start point and progress at a glance | Continue session, today’s drill streak, last 5 sessions, flagged hands, open rooms |
| Play setup | Configure a bot session | Table size, stack depth, bot style per seat, coach mode, bot speed |
| Table | Play hands against bots | Oval table, seats with stacks and bets, pot, board, action bar bottom right, coach panel on the right, hand log, flag button |
| Session summary | Close a session | Hands, net bb, bb/100, VPIP/PFR, flagged hands, coach’s biggest differences, “review now” |
| History | Find past hands | List with filters (date, position, result, tag, pot size, bots or room), search, export |
| Hand replayer | Review one hand | Step controls, street jump, show all cards (bot hands only), notes, tags, “play from here” |
| Drills hub | Pick a drill | Cards for each drill with accuracy and last played; Mistakes Only queue count |
| Drill player | Answer questions | Question, answer controls, timer, streak, coach panel with explanation |
| Range editor | Build and edit ranges | 13 x 13 grid, action palette, frequency slider, combo count, import/export |
| Equity calculator | Check equities | Hand and range inputs, board, dead cards, result bars, iteration count |
| Stats | Track progress | Stat table by position, leak flags, charts, date range filter |
| Settings | Preferences and data | Language, theme, deck colours, sound, coach mode, nickname, backup export/import, reset |
| Room lobby | Create or join a private room | Create form (table size, blinds, stack, timer, rebuys), join box for the room code, list of rooms I host |
| Room table | Play with friends | Seats with nicknames and stacks, action timer ring, host controls, emoji reactions, room code and share link |

**Flow 1: first run**

1. Choose a language: English, 简体中文 or 繁體中文.
2. Welcome screen states the app is play-money practice only, with an 18+ confirmation (see compliance section).
3. Enter a nickname for private rooms.
4. Land on Home with three suggested starts: “Play 6-max”, “Preflop Quick 20” and “Create a private room”.

**Flow 2: play, then review**

1. Play setup, then Table. Hero plays hands with the coach panel open and flags any that felt wrong.
2. On exit, Session summary lists flagged hands and the hands where hero differed most from the coach.
3. “Review now” opens the first of those hands in the replayer. Hero adds notes and tags.
4. Optional: “Play from here” to retry the decision.

**Flow 3: drill, then fix mistakes**

1. Drills hub, then Preflop trainer, then pick a spot pack and mode.
2. After each answer, the feedback panel shows the right action and the range grid.
3. Wrong answers go into the Mistakes Only queue, which Home surfaces the next day.

**Flow 4: play with friends in a private room**

1. Host opens Rooms, creates a room and sets table size, blinds, stack, timer and rebuy rule.
2. The app shows the room code and a share link; the host sends it to friends through their usual chat app.
3. Friends open the link or type the code and enter a nickname. The host approves each request; approved friends pick a seat.
4. Host starts the game. Each player sees only their own cards; the coach is off.
5. At the end, everyone sees the result summary in big blinds and can review their own hands.

**Design direction**

- **Clean, simple and fresh:** light background, plenty of white space and one fresh accent colour (for example teal-green) for main actions. **Should:** a dark theme.
- **Easy-to-find buttons:** main actions are large (at least 44 x 44 px), clearly labelled and always in the same place; the table’s action bar sits at the bottom right.
- **One main action per screen**, shown as the most prominent button; secondary actions are quieter.
- Soft green table felt; large, readable cards; four-colour deck available.
- Motion is short (under 250 ms) and can be turned off.
- No casino styling: no slot-machine sounds, flashing wins or celebration animations for big pots.
- Every label fits in English and in both Chinese scripts without being cut off.

## Poker rules the engine must implement

The engine follows standard No-Limit Hold’em cash-game rules. Every rule below needs at least one named unit test before the engine is considered done.

**Cards and dealing**

1. One 52-card deck per hand, shuffled with Fisher–Yates.
2. Live play uses a cryptographically secure random source (`crypto.getRandomValues`). Tests and “Replay this deal” use a seeded generator, and the seed is stored with the hand.
3. Two hole cards per player; burn cards are optional (they do not change odds) but if used they are recorded.

**Blinds, button and order of action**

1. Small blind and big blind are posted before the deal. The button moves one seat clockwise each hand.
2. Heads-up: the button posts the small blind, acts first preflop and last on every later street.
3. Preflop action starts left of the big blind; the big blind has the option to raise if no one has raised.
4. Postflop action starts with the first active player left of the button.
5. When a bot busts, its seat is removed or refilled per session settings; the button simply moves to the next occupied seat. Record this simplification in `DECISIONS.md` (casino “dead button” rules are not needed for practice).
6. **Could:** big-blind ante option.

**Betting**

1. Minimum bet is one big blind.
2. A raise must be at least the size of the largest previous bet or raise in that betting round.
3. A player may always go all-in for less than a minimum raise.
4. An all-in that is less than a full raise does **not** reopen betting for players who have already acted and are only facing that short raise; they may only call or fold.
5. A betting round ends when every player who is not all-in has acted and has matched the highest bet.
6. An uncalled bet, or the uncalled part of a bet, is returned to the bettor before the pot is awarded.

**Pots and showdown**

1. Build side pots from each player’s total contribution, from the smallest all-in upwards. Each pot lists the players eligible to win it.
2. When all remaining players are all-in, deal the rest of the board without further action. In private rooms the players still in the hand first choose to run it once, twice or three times (see F11); at bot tables it is always once.
3. Showdown order: the last aggressor on the final street shows first; if there was no bet on that street, the first active player left of the button shows first.
4. Bots muck losing hands at the table, but every card is saved in the history and visible in the replayer.
5. Split pots are divided equally. An odd chip goes to the first winning player left of the button; record this convention in `DECISIONS.md`.

**Hand ranking**

1. Each player’s hand is the best five cards from their two hole cards and the five board cards, so every hand is a five-card hand; the best hand wins. Order: straight flush, four of a kind, full house, flush, straight, three of a kind, two pair, one pair, high card.
2. Ace plays high or low in a straight (A-2-3-4-5 is the lowest straight); straights do not wrap (Q-K-A-2-3 is not a straight).
3. Ties are broken by kickers within the best five cards only. Suits never break ties.

**Amounts**

1. Store every amount as an integer number of chips, with the big blind fixed at 100 chips. Never use floating-point numbers for money in the engine.
2. The UI converts to big blinds for display (e.g. 250 chips = 2.5bb).
3. Invariant: total chips on the table are identical before and after every hand.

**Private room table rules**

1. Tables seat 2 to 10 players; the engine supports every size in that range.
2. A player joining mid-game either waits for the big blind or posts one to play at once, as the host sets.
3. A player sitting out is skipped and posts no blinds. On return they post one big blind or wait for it, as for a new player.
4. Each player has an action timer and a time bank. On timeout the server checks for them if checking is legal, otherwise folds.
5. A disconnected player stays on the clock; their seat and cards are held until they return, sit out by timeout, or the host removes them.
6. The server is the only source of truth. It shuffles with a secure random source, deals, validates every action with the engine and decides every pot; browsers only send action requests.

## Bot opponents

Bots should be believable, varied and beatable, each with clear tendencies the player can learn to exploit. They do not need to play near-optimal poker in the MVP.

**Profiles (starting values, to be tuned)**

Each profile is a JSON file under `data/bots/`. The figures below are typical player-type targets used to calibrate the logic, not verified benchmarks.

| Profile | VPIP target | PFR target | Postflop tendency |
| --- | --- | --- | --- |
| Nit | 10% to 14% | 8% to 12% | Bets strong hands, folds to aggression without a strong hand |
| Tight-aggressive (TAG) | 18% to 24% | 15% to 20% | Balanced c-betting, sensible value bets, some bluffs |
| Loose-aggressive (LAG) | 26% to 34% | 22% to 28% | Frequent c-bets and barrels, more bluffs, applies pressure |
| Calling station | 40% to 55% | 5% to 10% | Calls too often, rarely raises, rarely folds a pair |
| Maniac | 55% to 70% | 35% to 50% | Over-bets and over-bluffs, raises light |
| Range-based regular | From loaded ranges | From loaded ranges | Uses the owner’s range packs preflop; TAG logic postflop |

**Decision pipeline**

1. **Preflop:** look up the profile’s range for the situation (position, action before, stack depth) and pick an action using the range frequencies, with a small random variation.
2. **Postflop:** estimate the bot’s equity against the range it assigns the opponent (quick Monte Carlo, capped at 2,000 samples), then combine with pot odds, position, board texture and stack-to-pot ratio.
3. **Profile parameters** shift the thresholds: c-bet frequency, bluff frequency, call-down threshold, raise threshold and preferred bet sizes.
4. **Randomness:** every decision draws from a random source passed in, so the same seed always gives the same decisions in tests.

**Difficulty levels**

- **Easy:** tendencies are exaggerated, so leaks are easy to spot and punish.
- **Medium:** default profiles as above.
- **Hard:** tendencies are narrowed towards the range-based regular, with fewer obvious leaks.

**Interface**

All bots implement one function, so stronger bots (solver lookups, an AI model) can be added later without touching the engine:

```ts
interface Bot {
  id: string;
  profile: BotProfile;
  decide(view: PlayerView, legal: LegalActions, rng: Rng): Action;
}
```

`PlayerView` contains only what that seat may see: its own hole cards, the board, stacks, pot and public action. Bots must never read other players’ hole cards.

**Performance:** a bot decision takes under 200 ms on a mid-range phone.

**Private rooms:** bots never sit in private rooms; every seat is a real player.

## Technical architecture

PokerMate is a TypeScript monorepo with three parts. Pure logic packages (engine, bots, trainer, equity, coach) hold no UI code. A React web app uses them and stores single-player data on the device. A small room server runs the same engine for private rooms.

*Diagram: One engine runs in the browser for training and on the server for rooms (app architecture · web app, logic packages, room server and on-device storage)*

Single-player play never leaves the browser. In a private room, the server deals and decides every hand, and each browser receives only what its player may see.

**Stack**

| Layer | Choice | Notes |
| --- | --- | --- |
| Language | TypeScript, `strict` mode | Same language for logic, UI and server |
| Repository | pnpm workspaces monorepo | Packages can be tested and reused separately |
| UI | React with Vite | Fast dev server; static build |
| Styling | Tailwind CSS | Consistent spacing and theming for the clean, fresh look |
| App state | Zustand | Small, simple store; engine state stays inside the engine |
| Routing | React Router | Screen navigation |
| Heavy maths | Web Workers | Equity, coach and bot sampling off the main thread |
| Local storage | IndexedDB through Dexie | Single-player hands, drill results, ranges, settings |
| Offline / install | Service worker (PWA) | Single-player works offline |
| Translations | i18next or equivalent | English, Simplified Chinese and Traditional Chinese at launch |
| Charts | A lightweight chart library | Stats screens |
| Room server | Node.js with TypeScript | Runs the same engine package; deals and validates every room hand |
| Real-time link | WebSockets (for example Socket.IO or ws) | Live table updates between server and browsers |
| Server storage | SQLite to start; Postgres if needed | Rooms, nicknames, room hand histories |
| Hosting | The owner’s own server, running Docker | No hosting fee; see Self-hosting the room server below |
| Unit tests | Vitest | All packages and the server |
| Property tests | fast-check | Engine invariants over random hands |
| End-to-end tests | Playwright | Key flows in Chrome, Edge and Safari (WebKit); several browsers at once for rooms |
| Mobile (Phase 2) | Capacitor | Wraps the web build for iOS and Android |
| CI | GitHub Actions | Lint, type-check, test on every push |

Claude Code must check current versions and licences when installing. Prefer MIT, BSD or Apache-2.0 licences; avoid GPL code in anything shipped, in case of a later commercial release.

**Repository structure**

```text
pokermate/
  apps/
    web/                 React app (screens, components, stores, workers)
    server/              room server (rooms, codes, WebSocket handlers, storage)
    mobile/              Capacitor shell (Phase 2)
  packages/
    engine/              cards, shuffle, evaluator, betting state machine, pots, hand history
    bots/                bot interface, profiles, decision logic
    trainer/             drill generators, graders, range parser, spaced repetition
    equity/              enumeration and Monte Carlo equity, worker-friendly
    coach/               virtual coach rules and explanations
    protocol/            message types shared by web app and server
    shared/              types and utilities used by more than one package
  data/
    ranges/              starter range packs (JSON)
    bots/                bot profiles (JSON)
    coach/               coach rules (JSON)
    targets/             leak-finder target ranges (JSON)
    spots/               postflop spots (Phase 2)
  locales/
    en/  zh-Hans/  zh-Hant/          interface text
  docs/
    SPEC.md              this specification
    DECISIONS.md         decisions made during the build
  CLAUDE.md              commands, conventions and rules for Claude Code
```

**Implementation notes**

- **Engine as a state machine.** `createHand(config, seed)` returns a state; `applyAction(state, action)` returns a new state or a typed error. No hidden mutation, so any state can be saved, replayed or tested, in the browser or on the server.
- **Hand evaluator.** Use a proven fast method (lookup tables or perfect hashing) or a maintained, permissively licensed library after checking its tests. Target: at least 1 million Hold’em hand evaluations (best 5 of 2 hole + 5 board cards) per second in desktop Chrome.
- **Equity.** Exact enumeration when the number of run-outs is small (e.g. turn or river, or hand against hand on the flop); Monte Carlo otherwise. Always run in a Web Worker.
- **Persistence.** Save the in-progress single-player hand after every action so a page refresh resumes the same hand.
- **Server-authoritative rooms.** The room server holds the deck and full hand state. It sends each browser a filtered view with only that player’s hole cards. Browsers send action requests; the server validates them with the engine and broadcasts the result.
- **Network calls** only to the room server (private rooms) and to load the app itself. No analytics, tracking or paid third-party APIs.
- **Strategy and coach data live in `data/`**, never hard-coded, so the owner can replace ranges, bot profiles, coach rules and targets without code changes.
- **No hard-coded interface text.** Every label comes from `locales/`, in English, Simplified Chinese and Traditional Chinese.

**Self-hosting the room server**

The room server runs on the owner’s own server at first. Claude Code should package it so that set-up and updates take one command each, and write the steps in `docs/DEPLOY.md` in plain English.

- **Package:** Docker Compose with the room server and a reverse proxy; the server runs as a non-root user inside its container.
- **Address:** friends connect over HTTPS at a domain name (for example `poker.<your-domain>`), with a free, automatically renewed certificate (Let’s Encrypt).
- **Reaching it from outside:** if the server sits behind a home or office router, forward port 443 only, or use a tunnel service (for example Cloudflare Tunnel) so no router ports are opened. Close every other port.
- **Keep it apart from business data:** run it on a machine and network segment separate from anything holding RC Partners or client files. A game server open to the internet should never sit beside confidential records.
- **Backups and health:** nightly backup of the SQLite database, kept for 7 days; a health-check page; logs rotated and kept for 14 days.
- **Clean-up:** a daily job deletes room hands older than each room’s chosen period (30 to 90 days).
- **Updates:** keep the operating system and Docker images patched; `docs/DEPLOY.md` includes the update command.
- **Later move:** the same package can move to a cloud host with no code changes if the owner’s server becomes inconvenient.

## Data model and hand history format

The core types below are the starting contract between packages. Claude Code may extend them but should record any breaking change in `DECISIONS.md`.

```ts
// Cards: rank + suit, e.g. "As", "Td", "7c"
type Rank = '2'|'3'|'4'|'5'|'6'|'7'|'8'|'9'|'T'|'J'|'Q'|'K'|'A';
type Suit = 's'|'h'|'d'|'c';
type Card = `${Rank}${Suit}`;

type Street = 'preflop'|'flop'|'turn'|'river'|'showdown';
// Labels depend on table size (2 to 10 seats); heads-up uses BTN and BB
type Position = 'UTG'|'UTG+1'|'UTG+2'|'MP'|'LJ'|'HJ'|'CO'|'BTN'|'SB'|'BB';

// All amounts are integer chips; big blind = 100 chips
type Chips = number;

type Action =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call'; amount: Chips }
  | { type: 'bet'; amount: Chips }      // total bet this street
  | { type: 'raise'; to: Chips }        // raise to this total
  | { type: 'allIn'; to: Chips };

interface SeatConfig { seat: number; name: string; isHero: boolean; botProfileId?: string; playerId?: string; stack: Chips; }

interface ActionRecord { seq: number; street: Street; seat: number; action: Action; potAfter: Chips; stackAfter: Chips; }

interface PotResult { amount: Chips; eligibleSeats: number[]; winners: number[]; winningHand?: string; }

interface HandHistory {
  id: string;               // UUID
  sessionId: string;        // bot session or room id
  mode: 'bots'|'room';
  startedAt: string;        // ISO 8601
  engineVersion: string;
  seed: string;             // deck seed for exact replay (bot hands only)
  tableSize: number;        // 2 to 10
  bigBlind: 100; smallBlind: 50;
  buttonSeat: number;
  seats: SeatConfig[];
  holeCards: Record<number, [Card, Card]>;   // bot hands: all seats; a room player's copy: own + shown only
  board: Card[];
  actions: ActionRecord[];
  pots: PotResult[];
  netResult: Record<number, Chips>;          // per seat; must sum to 0
  coachAdvice?: Record<number, string>;      // action seq -> coach suggestion (training only)
  tags: string[];
  notes: string;
  flagged: boolean;
}

interface RangeCell { hand: string; freqs: Partial<Record<'fold'|'call'|'raise'|'allIn', number>>; } // e.g. "AKs", freqs sum to 1
interface RangeChart { id: string; name: string; spot: SpotKey; cells: RangeCell[]; source: 'starter'|'owner'|'imported'; }
interface SpotKey { tableSize: number; heroPos: Position; stackBb: number; actionBefore: string; } // e.g. "CO:open2.5"

interface DrillAttempt { id: string; drill: 'preflop'|'outs'|'potOdds'|'equity'|'combos'|'postflop';
  promptRef: string; answer: unknown; correct: boolean | 'inaccurate'; msTaken: number; at: string; }

// Private rooms (server side)
interface RoomSettings { tableSize: number; smallBlind: Chips; bigBlind: Chips; startingStack: Chips;
  actionTimerSec: number; timeChips: number; rebuy: 'off'|'hostApproval'|'auto';
  idleCloseMin: number; historyDays: number; } // every join needs host approval; historyDays 30 by default, max 90
interface Room { id: string; code: string; hostPlayerId: string; settings: RoomSettings;
  status: 'waiting'|'running'|'paused'|'closed'; createdAt: string; lastActiveAt: string; }
interface RoomPlayer { playerId: string; nickname: string; seat: number | null; stack: Chips;
  status: 'active'|'sittingOut'|'disconnected'; timeChipsLeft: number; rebuyRequested: number; }

// Messages (packages/protocol)
type ClientMsg =
  | { t: 'join'; code: string; nickname: string; password?: string }
  | { t: 'sit'; seat: number } | { t: 'sitOut' } | { t: 'back' }
  | { t: 'act'; handId: string; action: Action }
  | { t: 'rebuy'; buyIns: number } | { t: 'timeChip'; handId: string }
  | { t: 'runs'; handId: string; runs: 1|2|3 }   // all-in: how many times to run it
  | { t: 'host'; cmd: 'start'|'pause'|'resume'|'end'|'remove'|'approveJoin'|'approveRebuy'|'setBlinds'; target?: string; value?: number }
  | { t: 'emoji'; code: string };
type ServerMsg =
  | { t: 'room'; room: Room; players: RoomPlayer[] }
  | { t: 'view'; view: PlayerView }      // only this player's hole cards
  | { t: 'runs'; handId: string; deadline: number; picks: Record<number, number> }
  | { t: 'result'; handId: string; pots: PotResult[]; shown: Record<number, [Card, Card]> }
  | { t: 'error'; code: string; message: string };
```

**Local database tables (IndexedDB)**

| Table | Holds | Key indexes |
| --- | --- | --- |
| `sessions` | One row per play session: settings, start/end time, totals | `startedAt` |
| `hands` | `HandHistory` records | `sessionId`, `startedAt`, `flagged`, `tags` |
| `ranges` | Range packs and charts | `packId`, spot key |
| `drillAttempts` | Every drill answer | `drill`, `at`, `correct` |
| `reviewQueue` | Spaced-repetition items and due dates | `dueAt` |
| `settings` | One settings record | none |

**Room server tables**

| Table | Holds | Kept for |
| --- | --- | --- |
| `rooms` | Code, host, settings, status, timestamps | 30 days after closing by default; the host can choose up to 90 |
| `room_players` | Nickname, seat, stack, status per room | Same as the room |
| `room_hands` | Full hand records, including all hole cards, for audit and replay | Same as the room |

The server never stores email addresses, real names or payment details. A player can download their own room hands, filtered as set out in F11.

**Rules for the format**

- Every record carries a schema version; add migrations rather than breaking old data.
- Backup export is a single JSON file containing all tables plus the schema version.
- `netResult` must sum to zero for every hand; the engine test suite checks this.

## Non-functional requirements

PokerMate must feel instant, keep single-player data on the device, keep room games fair and private, and work fully in English and Chinese.

| Area | Requirement |
| --- | --- |
| Speed | Table animations at 60 frames per second; bot and coach decisions under 200 ms; app ready within 3 seconds on a repeat visit |
| Equity speed | 100,000 Monte Carlo trials, hand against range, in under 1 second on a desktop browser |
| Room speed | An action appears on every player’s screen within 300 ms on normal home internet in Australia |
| Offline | Every single-player feature works with no connection after the first load; private rooms need internet |
| Data and privacy | Single-player data stays on the device. The room server stores only nicknames, room settings and room hands, kept 30 days after a room closes by default, or up to 90 days if the host chooses. No accounts, analytics or tracking |
| Room security | Codes are random and not guessable; join attempts are rate-limited per connection; all traffic uses TLS; the server validates every action and never sends a player another player’s hole cards before showdown |
| Accessibility | Target WCAG 2.2 level AA; full keyboard play; screen-reader labels for every card and action; colour is never the only signal; four-colour deck |
| Screen sizes | Designed for desktop from 1280 px wide; usable at 1024 px; must not break on a phone (full phone layout in Phase 2) |
| Reliability | No crash on any legal action sequence; a refresh mid-hand resumes the same hand, at a bot table or in a room |
| Security | Strict Content Security Policy; no `eval`; dependencies checked with `pnpm audit` in CI |
| Randomness | Secure random source for every live deal, in the browser and on the server; seeded generator only for tests and bot-hand replays |
| Code quality | TypeScript strict; ESLint and Prettier; engine package test coverage at least 90% of lines and branches |
| Localisation | English, Simplified Chinese and Traditional Chinese at launch; no text hard-coded in components; every screen checked in all three languages |
| Running cost | No paid services; the room server runs on the owner’s own hardware (a domain name may carry a small yearly fee) |

## Testing and acceptance criteria

The engine is test-first: no betting or pot logic is written before its failing test exists. Each milestone is done only when its acceptance checks pass in CI.

**1. Hand evaluator check against full enumeration**

PokerMate plays Texas Hold’em only. Every hand is a five-card hand: the best five cards from a player’s two hole cards and the five board cards. The evaluator must reproduce the counts below exactly. The first column covers every possible five-card hand; the second covers every Hold’em deal of two hole cards plus five board cards, each scored by its best five cards. Both columns were re-computed by full enumeration on 19/12/2026 while preparing this spec.

| Category | Any 5 cards | Hold’em deals (best 5 of 2 + 5) |
| --- | --- | --- |
| Straight flush (incl. royal) | 40 | 41,584 |
| Four of a kind | 624 | 224,848 |
| Full house | 3,744 | 3,473,184 |
| Flush | 5,108 | 4,047,644 |
| Straight | 10,200 | 6,180,020 |
| Three of a kind | 54,912 | 6,461,620 |
| Two pair | 123,552 | 31,433,400 |
| One pair | 1,098,240 | 58,627,800 |
| High card | 1,302,540 | 23,294,460 |
| **Total** | **2,598,960** | **133,784,560** |

Also required: tie-break tests for kickers, the wheel (A-2-3-4-5), no wrap-around straights, and board-plays split pots.

**2. Named rule tests (minimum set)**

- [ ] Heads-up blinds and order of action, preflop and postflop
- [ ] Big blind option when the pot is limped
- [ ] Minimum raise after a previous raise (raise increment carried forward)
- [ ] Short all-in raise does not reopen betting for players who already acted
- [ ] Short all-in raise does allow raising for a player who has not yet acted
- [ ] Uncalled bet returned before showdown
- [ ] Three-way all-in with three different stack sizes: main pot plus two side pots, correct eligibility
- [ ] Side pot won by a different player from the main pot
- [ ] Split pot with an odd chip
- [ ] Board plays (all players split)
- [ ] Everyone folds to the big blind preflop
- [ ] All-in preflop: board runs out with no further action
- [ ] Button movement when a seat is emptied
- [ ] Showdown order: last aggressor first; first left of button when the river checks through

**3. Property tests (fast-check)**

Run at least 100,000 random hands with random legal actions and random stacks. For every hand: total chips are unchanged, no stack goes negative, pots equal total contributions, `netResult` sums to zero, the hand always ends, and replaying from the stored seed and actions gives the same result.

**4. Equity checks**

- Exact enumeration of hand against hand preflop covers all 1,712,304 five-card boards; results must match a second, independent brute-force implementation in the test suite.
- Monte Carlo at 200,000 trials must land within 0.5 percentage points of the exact figure for a fixed list of matchups.

**5. End-to-end tests (Playwright)**

- Play 20 hands of 6-max at fastest bot speed with no errors; session summary totals match the stored hands.
- Complete a Quick 20 preflop drill with the coach on, then with it off; accuracy shown matches stored attempts.
- Flag a hand, open it in the replayer, step to the river, add a note, reload, and see the note persist.
- Export a backup, reset all data, import the backup, and see identical history and stats.
- Keyboard-only: play a full hand using shortcuts.
- Switch to Simplified Chinese, then Traditional Chinese, and visit every screen: no untranslated or cut-off text.

**6. Private room tests**

- [ ] No message to a browser ever contains another player’s hole cards before showdown (checked on every WebSocket message in tests)
- [ ] A join request receives no table, seat or hand data until the host approves it; a declined request gets nothing
- [ ] Ten simulated players play 1,000 hands: chips conserved, no desync between server and browsers
- [ ] A wrong or expired room code is refused; repeated wrong codes are rate-limited
- [ ] Timeout checks when checking is legal, otherwise folds; two timeouts in a row sit the player out
- [ ] Disconnect and reconnect within the timer keeps the seat and cards, with no new approval needed
- [ ] Host start, pause, resume, remove player and blind change work between hands
- [ ] A room player’s downloaded history contains no other player’s mucked cards
- [ ] The coach cannot be opened in a room, by button, shortcut or settings
- [ ] Room hands older than the room’s chosen period (30 to 90 days) are deleted by the daily clean-up job
- [ ] End-to-end: four browsers join one room by code, the host approves each, and they play 20 hands

**7. Owner sign-off**

- [ ] MVP: owner plays 200 hands against bots with no rule errors found
- [ ] MVP: starter range pack loads; owner can replace it, and the coach then uses the new charts
- [ ] MVP: stats match a manual count on a sample of 20 hands
- [ ] MVP: every screen works in English, Simplified Chinese and Traditional Chinese in desktop Chrome, Edge and Safari
- [ ] MVP: single-player features work offline after first load
- [ ] Version 1: owner and at least 3 friends, each at home, play 100 hands in a private room on the owner’s own server with no dropped games

## Delivery milestones

Claude Code builds version 1 in seven milestones, M0 to M6, then Phase 2. M0 to M5 deliver the single-player MVP; M6 adds private rooms. It stops for owner review at the end of each milestone. No dates are set; each milestone is gated by its “done when” checks, not by time.

*Diagram: Seven gated milestones to version 1, then Phase 2 by approval (delivery roadmap · 7 milestones to version 1, each with a gate)*

Each milestone starts only when the gate before it passes. Private rooms come last in version 1 because they reuse the finished engine; the detail for each milestone is below.

1. **M0 Project setup**
   - Monorepo, TypeScript strict, ESLint, Prettier, Vitest, GitHub Actions CI, translation set-up with English, Simplified Chinese and Traditional Chinese files.
   - `CLAUDE.md` with build, test and lint commands; `docs/SPEC.md`; empty `docs/DECISIONS.md`.
   - Done when: CI passes on a placeholder test and the dev server shows a blank app shell that switches language.
2. **M1 Game engine**
   - Cards, seeded and secure random sources, evaluator, betting state machine for 2 to 10 seats, side pots, hand history.
   - Done when: every named rule test, the enumeration counts and the property tests pass, and engine coverage is at least 90%.
3. **M2 Bots and playable table**
   - Bot interface and the six profiles; Play setup, Table and Session summary screens in the clean, fresh style; save after every action.
   - Done when: the 20-hand end-to-end test passes and the owner can play in a desktop browser.
4. **M3 History, replayer and stats**
   - History list with filters, replayer, tags and notes, basic stats by position, charts.
   - Done when: the replayer end-to-end test passes and stats match a manual count of 20 hands.
5. **M4 Trainers and virtual coach**
   - Range editor, preflop trainer with the starter pack, odds and equity drills, Mistakes Only queue, virtual coach in drills and at bot tables.
   - Done when: the Quick 20 end-to-end test passes with the coach on and off, and a range pack survives export then import unchanged.
6. **M5 Polish: the MVP**
   - Full Simplified and Traditional Chinese translations, equity calculator, offline mode, accessibility pass, settings, backup and restore, leak finder.
   - Done when: the MVP items of the owner sign-off checklist pass.
7. **M6 Private rooms**
   - Room server, protocol package, room codes, lobby, room table, host controls, timers, reconnect, room hand history; Docker deployment package and DEPLOY.md guide, installed on the owner’s own server.
   - Done when: every private room test passes and the owner and at least 3 friends play 100 hands from their own homes.
8. **Phase 2 (each item separately approved)**
   - Postflop spot trainer, tournaments with ICM, phone layout and app packaging.

## Compliance guardrails (Australia)

PokerMate must stay a play-money practice tool shared only among friends. That means no money in or out, chips with no value, an 18+ confirmation, and nothing that helps during live real-money play. These guardrails are design requirements, not legal advice; review them with a lawyer before any wider release.

**1. Real-money gambling**

- The ACMA states that offering online poker to Australians is illegal under the *Interactive Gambling Act 2001*. In 2026 the Federal Court ordered $24.24 million in penalties against the providers and promoters of the PPPfish, Shuffle Gaming and Redraw Poker services ([ACMA](https://www.acma.gov.au/articles/2026-07/federal-court-sets-24-million-penalties-illegal-online-gambling-services)).
- Those services used virtual chips that could be bought and sold for real money. PokerMate must avoid any feature that resembles this.
- **Design rules:** chips can never be bought, sold, transferred between users, won as prizes or exchanged for anything of value. No prize leaderboards. No links to real-money poker sites.
- **Private rooms:** results show in big blinds only. There are no buy-in amounts in dollars, no record of who owes whom, no settle-up feature and no payment links. The room rules screen states that rooms are for play money only and must not be used to settle real-money games.

**2. Classification of simulated gambling**

- Since 22/09/2024, video games containing simulated gambling are restricted to adults with a minimum R18+ classification, and this applies to games on phones and tablets ([Australian Classification](https://classification.gov.au/classification-ratings/new-classifications-for-gambling-content-video-games)).
- That page does not define where “simulated gambling” starts. Whether a training tool where users play hands against bots or friends is caught needs advice. The safe assumption is that it is.
- Keeping PokerMate private to friends, with no public or app store release, lowers the exposure but does not settle the question. Confirm before any wider release.
- **Design rules:** 18+ confirmation on first run and when joining a room; no paid loot boxes or other chance-based purchases.

**3. App store policies**

Not relevant while PokerMate stays a private web app. If it is packaged for app stores in Phase 2, review Apple’s and Google’s current rules for simulated gambling apps first; they were not checked for this spec.

**4. No live assistance**

PokerMate has no hand import and no feature that reads, overlays or advises on a real-money poker site. The virtual coach works only inside PokerMate’s own training sessions.

**5. Privacy**

Single-player data stays on the device. Private rooms store only nicknames, room settings and room hands on the room server, kept 30 days after a room closes by default, or up to 90 days if the host chooses. Tell friends what is stored when they first join. If accounts, emails or a wider release are added later, assess *Privacy Act 1988* obligations and publish a privacy policy first.

**6. Responsible gambling message**

The About screen states that the app is for practice only and links to Gambling Help Online (gamblinghelponline.org.au).

**7. Content and licences**

Do not copy paid range charts, course material or another product’s branding. The owner supplies or licenses any strategy content beyond the starter pack, and every code dependency’s licence is checked when it is added.

## Instructions for Claude Code

Put the working rules below into `CLAUDE.md` at the start of M0, then start each session with the kick-off prompt.

**Working rules**

1. Read `docs/SPEC.md` at the start of every session. Work on one milestone at a time, in order.
2. Before coding a milestone, post a short plan: files to create, tests to write, open questions. Wait for the owner’s OK.
3. Engine work is test-first: write the failing test, then the code.
4. Packages under `packages/` never import React, browser APIs, server code or storage code.
5. Keep strategy and coach data (ranges, bot profiles, coach rules, targets) in `data/` as JSON; never hard-code it.
6. Keep all interface text in `locales/`, in English, Simplified Chinese and Traditional Chinese; never hard-code a label.
7. Ask before adding any dependency not in the stack table, and state its licence.
8. Record every non-trivial choice in `docs/DECISIONS.md`: date, decision, reason, alternatives.
9. Never add payments, purchasable items, money values, debt or settle-up records, ads, analytics, tracking, paid third-party APIs or links to real-money poker sites.
10. In private rooms the server decides everything. Never send a player another player’s hole cards before showdown, and never let the coach run in a room.
11. Run lint, type-check and all tests before saying a task is finished, and report the results.
12. Commit in small steps with clear messages; one branch per milestone, merged after owner review.
13. At the end of each milestone, give a short summary: what was built, how to run it, test results, known gaps.

**Kick-off prompt (paste into Claude Code)**

```text
You are building PokerMate, a play-money No-Limit Hold'em practice app. The full specification is in docs/SPEC.md (I will paste it if the file does not exist yet: save it there first).

1. Read the whole spec.
2. Create CLAUDE.md from the "Instructions for Claude Code" section.
3. Start Milestone M0 only.
4. Before writing any code, reply with:
   - the repository structure you will create,
   - the exact tools and versions you plan to install, with licences,
   - any questions about the spec.
Then wait for my OK.

After M0 is approved, plan M1 (game engine) the same way, starting with the full list of test names you will write for the rules in the "Poker rules the engine must implement" section.
```

**Prompt for each later milestone**

```text
M<n> is approved. Re-read docs/SPEC.md and docs/DECISIONS.md, then post your plan for M<n+1>: files, tests, open questions. Wait for my OK before coding.
```

## Owner’s answers

The owner answered two rounds of questions on 19/12/2026. Each answer is now built into the sections listed.

| Question | Answer | Reflected in |
| --- | --- | --- |
| Device that matters most at launch | Desktop browser | Key decisions; Non-functional requirements |
| Cash games or tournaments | Cash games first, tournaments later; private rooms for up to 10 friends, entered with a code | F11, F13; Delivery milestones |
| Range charts and coaching | A virtual coach as reference in training sessions, with an option to turn it off | F10 |
| Audience | Private, close friends only | Key decisions; Compliance |
| Language | English, with Chinese as an option | F9; Non-functional requirements |
| Paid AI coach on the owner’s API key | No | AI coach removed; built-in virtual coach instead |
| Poker-site hand import | Not needed | Import feature removed |
| Name and style | PokerMate; clean, simple, fresh design with easy-to-find buttons | Design direction |
| Chinese script | Both Simplified and Traditional | Key decisions; F9; Non-functional requirements |
| Range charts for the coach | The starter pack for now | Key decisions; F10 |
| Room server hosting | The owner’s own server at first | Stack; Self-hosting the room server; M6 |
| Who can join a room | The host approves every join | F11; Private room tests |
| Bots in private rooms | No | F11; Bot opponents |
| Keeping room hand histories | 30 days by default, with an option of up to 90 days | F11; Data model; Non-functional requirements |
| Poker variant | Texas Hold’em only, with 5-card hands; no 7-card stud | Key decisions; Poker rules; Testing |

## Open questions

- [ ] Where will the server sit (home or office), and is there a domain name to point at it? The answer decides the set-up steps in `docs/DEPLOY.md`; Claude Code can start M0 to M5 without it.

## Sources

- [Federal Court sets $24 million in penalties for illegal online gambling services](https://www.acma.gov.au/articles/2026-07/federal-court-sets-24-million-penalties-illegal-online-gambling-services), ACMA
- [New classifications for gambling content in video games](https://classification.gov.au/classification-ratings/new-classifications-for-gambling-content-video-games), Australian Classification
- Hand category counts: full enumeration of all 2,598,960 five-card hands and all 133,784,560 Hold’em deals of 2 hole cards plus 5 board cards, run on 19/12/2026
