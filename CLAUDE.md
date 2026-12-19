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

To be filled in during M0, once the toolchain is approved and installed:

- Install: _TBD_
- Dev server: _TBD_
- Build: _TBD_
- Lint: _TBD_
- Type-check: _TBD_
- Test: _TBD_
- Format: _TBD_

## Conventions

- TypeScript `strict` everywhere.
- Engine amounts are integer chips; big blind = 100 chips. No floating-point money in the engine.
- Licences: prefer MIT, BSD or Apache-2.0; no GPL code in anything shipped.
- Dates in docs: DD/MM/YYYY.
