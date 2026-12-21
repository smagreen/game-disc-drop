# Disc Drop: handoff

Status as of 2026-12-21. Start here when picking the work up in a fresh session.

## Where things stand

- All 14 tasks in the plan are built, and each passed an independent review. The game is fully playable: title screen, all three levels, the Expert loading-order setup, HUD, end screen, How to play and synthesized sound.
- A whole-branch review and one fix wave are done.
- Last full verification (before the final fix wave was re-reviewed):
  - `npm run typecheck`: clean
  - `npm test`: 167/167
  - `npm run build`: ok
  - `npx playwright test --repeat-each=10`: 20/20
  - `npm run test:slow`: Expert beat Beginner 20–0–0
- To run the game: `npm install`, then `npm run dev`.

Key documents:
- `docs/superpowers/specs/2026-12-21-disc-drop-design.md`: the design. This is the binding authority.
- `docs/superpowers/plans/2026-12-21-disc-drop.md`: the 14-task implementation plan. All tasks are done; the checkboxes weren't ticked.
- `README.md`: how to run it and a summary of the rules.
- `docs/mockups/glass_v2.py`: generator for the approved visual mockup (glass and glow, acrylic discs). Run `python3 docs/mockups/glass_v2.py out.html`.

## Outstanding bugs

### Important (fix first)

1. **Enter on a focused HUD button activates the button while a dial is held by keyboard.**
   - Files: `src/ui/input.ts`, around `keyBelongsToTarget` and the Enter handling (about lines 536 and 605).
   - Repro: click Restart (or Mute) so it keeps focus, then play by keyboard: `1`, arrow keys, then Enter. Enter goes to the focused button, so Restart throws the game away, or Mute toggles and the dial stays held. The intended behaviour is that the dial is released and the turn ends.
   - Fix: when a dial is held by key, Enter always belongs to the game (release it and call `preventDefault`), even if the target is a button. When no dial is held, leave Enter to the button.
   - Update the test in `tests/ui/input.test.ts` (about lines 1086–1097), which currently locks in the wrong behaviour.
   - Mouse play isn't affected.

### Minor (deferred, not blocking)

- **Stale Expert request.** An Expert move request from an abandoned game still occupies the single worker, so the next game's first computer move can be delayed by up to about 0.45 s. Fix: terminate or replace the worker on `Controller.stop()` and `start()`.
- **Tray drop takes a shortcut.** The animated dial 5 → tray drop is a straight line that cuts across the channel's bend. Fix: route it through the `trayChannel` waypoints (`src/render/animator.ts`).
- **Small jump before a drop.** A disc waiting to leave a slot is drawn at the exact exit angle, so it can jump up to about 6°. Fix: use the last drawn pose.
- **Next chute drop starts early.** The next chute disc starts its drop while the previous one is still sliding, from index about 0.5 instead of 0.
- **Weak compression test.** The animator's compression test assertion is weak, and the compression count includes computer tray markers.
- **`main.ts` menu flow is untested and growing.** Consider extracting an app-flow module.
- **Weak e2e checks.** The e2e test has no touch emulation for the phone viewport, and nothing tests `orientationchange`.
- **Scripts aren't typechecked.** `scripts/` is outside `npm run typecheck`, because there is no `@types/node`.
- **Shallow freeze.** `BOARD` (`src/engine/geometry.ts`) is only shallow-frozen.
- **DOM lib is global.** The DOM lib applies project-wide, so the "no browser APIs in `src/engine`/`src/ai`" rule isn't enforced by the type system.
- **Unknown disc ids.** `src/ai/evaluate.ts` silently skips unknown disc ids, while `observe` throws on them. Pick one policy.
- **Colour parsed from the id.** `endText` reads a disc's colour from its id format (`id[1]`).
- **Expert isn't seed-reproducible.** Expert's moves depend on wall-clock time (an anytime search), so Expert games can't be reproduced from a seed alone.
- **Sound is untuned.** Nobody has listened to it yet; tune the levels by ear (`src/ui/audio.ts`).

## Decisions made during the build (overriding or filling in the plan)

- **Fast and slow drags must match:** sweeps resolve drops only at 0.5° grid points in the range (a, b]. The final rotation is set exactly to b, but nothing is resolved there unless b is a grid point. Spec §4.2 outranks the plan's "sample b itself".
- **`endTurn` on a finished game** only clears the active turn: no lock, no turn swap.
- **`judgeStep` throws on an unknown disc id.** A side owning no discs can never win. This is deliberate, so that AI solo simulations work.
- **The AI sees only an `Observation`.** It simulates on `toSoloState(o)`, so it can't read the player's face, and this is structural, not by convention.
- **Uncounted moves:** candidate moves that leave the turn uncounted are discarded. If the computer's move still isn't counted, the controller retries with a new seed up to 3 times, then forces a +10° sweep.
- **Worker error:** if the worker fails, the computer's move falls back to `chooseMove` on the main thread.
- **Scoring:** the score has an alignment term, because without it every level stalled. `DIAL_PROGRESS` is 10/20/30/40/50, so a transfer always beats staying aligned.
- **Expert search size:** 6 candidates, 3 replies per dial, follow-ups every 30°, and a 400 ms anytime budget. The ranking phase is under the deadline too.
- **Slow tests:** the Expert vs Beginner match is in `tests/ai/match.slow.test.ts` (`npm run test:slow`), not the default suite.
- **Solvability:** all 120 Expert loading orders are solvable (`src/ai/solvable.ts`, made by `scripts/check-solvability.ts`). Difficulty = the fewest turns across several searches, and it's an upper bound.
- **Geometry is frozen:** `src/engine/geometry.ts` must not change without regenerating `src/ai/solvable.ts` and re-running the AI tests.
- **Test hook:** `window.__discDrop` exists only in non-production builds. The e2e test builds with `--mode test` into `dist-test/` and serves it on port 5300.
- **Keyboard input** is live only on the game screen.
- **Computer tray panel:** it updates live from `onComputerTrayArrival`, and is refreshed at game over.
- **The no-op turn check** uses `Math.abs(Δ) < 1e-9`.

## Visual choices still open to change

- Disc numbers rotate with their dial. They could be kept upright instead.
- The Normal level's 10-disc tray uses two rows of five.
- Chute discs are slightly smaller and dimmer than in the mockup.
