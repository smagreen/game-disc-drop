# Disc Drop: handoff

Status as of 2026-12-21. Start here when picking the work up in a fresh session.

## Where things stand

- All 14 tasks in the plan are built, and each passed an independent review. The game is fully playable: title screen, all three levels, the Expert loading-order setup, HUD, end screen, How to play and synthesized sound.
- A whole-branch review and one fix wave are done.
- Last verification, 2026-12-21, after the Beginner AI fix:
  - `npm run typecheck`: clean
  - `npm test`: 168/168
  - `npm run e2e`: 2/2
  - The slow match (`tests/ai/match.slow.test.ts`'s 20 games, same seeds, run in four parallel parts): Expert beat Beginner 16–4–0.
  - Not re-run since the earlier verification: `npm run build` (was ok), `npx playwright test --repeat-each=10` (was 20/20).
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

2. **On Expert the computer rarely gets a disc into its tray. (Beginner part fixed 2026-12-21; see Decisions.)** Found in playtesting 2026-12-21: the computer's tray panel never fills. It isn't a display bug. The HUD wiring (`onComputerTrayArrival` → `hud.setComputerTray`) is fine, and on Normal the panel fills as expected. The computer really doesn't score.
   - The computer plays at the game's level (`controller.ts` passes `s.level` to the AI). The Beginner AI (`chooseBeginner`, `src/ai/levels.ts`) picks a uniformly random move from the ones that don't lose at once. It has no aim, so it practically never threads a disc through all five dials.
   - Headless measurement (real engine and AI, computer vs a stand-in player, seeds 100+):

     | Level | Stand-in player | Games | Computer scored in | Result |
     |---|---|---|---|---|
     | Beginner | random (Beginner AI) | 30 | 0 games | all draws at 30 turns |
     | Beginner | greedy (Normal AI) | 30 | 3 games, 1 disc each | player won all 30 |
     | Normal | random | 30 | 30 games | computer won all 30, ~10 discs each |
     | Expert | random | 4 | 1 game, 1 disc | all draws |
     | Expert | greedy | 6 | 3 games, 1–2 discs | all draws |

   - Expert: on the Expert level, with hard loading orders, the Expert AI rarely scores before the 30-turn no-progress draw. The existing slow test only shows that Expert beats Beginner, on the Beginner level, so it never caught this.
   - Beginner: **fixed.** Beginner now plays Normal's greedy pick 70% of the time. Test: `beginner computer scores against a beginner opponent` in `tests/ai/levels.test.ts`.
   - Expert, still to do: look at the search and scoring with non-1–5 orders, and at whether 30 turns is too short for that level (spec §3.7 leaves 30 to playtesting).
   - Add the same kind of test for Expert on the Expert level once it's fixed.

### Visual changes from playtesting (2026-12-21)

Owner-requested changes to how the board looks. Items 1–4 change only the renderer. Items 5–6 move a channel, so they change `src/engine/geometry.ts`. That geometry is frozen, so changing it means regenerating `src/ai/solvable.ts` (`scripts/check-solvability.ts`) and re-running the AI tests, including `npm run test:slow`.

1. **Slot mouths look pinched.** Each slot is a pill shape, `roundRect` with radius `slotWidth/2` (`src/render/dialView.ts`, the slot loop). The mouth at the rim is rounded, so the opening looks narrow. Fix: square off the mouth, or flare it slightly; keep only the inner end rounded. The disc's resting point (`slotDepthFromRim`) is unchanged.
2. **No dial numbers.** Nothing on the board shows which dial is 1–5, yet keys 1–5 select dials. Spec §3.1 allows printed numbers as decoration. Fix: draw a number on each dial, in a fixed spot that doesn't turn with the dial (in the static `top` part), so the keyboard mapping is readable.
3. **Knobs should be knurled.** The hub is a smooth glossy bead (`top` part in `dialView.ts`). Fix: give it a knurled (serrated or ridged) edge, like the discs' dotted rim (`src/render/textures.ts`).
4. **Channels lack contrast.** Channels are filled `#080b10` over a cyan glow at alpha 0.35 (`strokeChannels` in `src/render/boardView.ts`), and almost vanish against the board. Fix: brighter cyan edge lines along each channel, and/or a stronger glow. The bloom layer (`createBloomLayer`, `src/render/effects.ts`) pulses over them too, so check both.
5. **3 → 4 channel is level.** Exit 210° on dial 3 and entry 60° on dial 4 sit at the same height (y ≈ 458), so the channel is horizontal and doesn't look like a disc would fall along it. Fix: move the exit higher on dial 3 and/or the entry lower on dial 4 (e.g. exit ~225°, entry ~75°), so the channel slopes down towards dial 4. The entry must still point back at dial 3 (spec §3.2).
6. **3 → 5 channel leans the wrong way.** It runs from dial 3 at 150° (x ≈ 364) down to dial 5 at 345° (x ≈ 357), leaning slightly left while the exit points down-right. Fix: make it vertical, with both ends at the same x. Example: a dial-5 entry at about 349°, or change both angles to meet under dial 3.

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

## Playtest notes

Jot issues and ideas from playing here, one line each; rough is fine. Each session triages them: a note gets written up under Outstanding bugs or Visual choices (or done), then removed from this list.

(none yet)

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
- **Beginner AI (overrides spec §5's original wording, now updated):** with chance `BEGINNER_GREEDY_CHANCE` = 0.7 it plays Normal's greedy one-move pick among safe moves, otherwise a random safe move. The purely random version scored in 0 of 30 headless games. Tuning, 20 Beginner-level games per row:
  - vs a random opponent: 0.5 → mostly draws; 0.7 → computer wins 17, draws 3.
  - vs a greedy opponent: 0.7 → computer scores in 20/20 games (avg 3.3 discs), loses all 20.
  - The slow match is now Expert 16, Beginner 4, no draws (was 20–0–0).

## Visual choices still open to change

- Disc numbers rotate with their dial. They could be kept upright instead.
- The Normal level's 10-disc tray uses two rows of five.
- Chute discs are slightly smaller and dimmer than in the mockup.
