---
created: 2026-12-21
tags:
  - gaming
  - design
---
# Disc Drop: Design

Companion to the "Disc Drop" rules note in Steve's Obsidian vault. The mockup generator is in `docs/mockups/`.

Marked **(builder's call)** = a default chosen during design that the builder may adjust. Everything else was decided with Steve.

## 1. Intent

A browser version of a two-sided dial-and-disc strategy game Steve loved as a kid. It's mostly **nostalgia**: it should feel like sitting across the table from someone, turning dials and listening for discs dropping, with a polished modern look. One human plays against the computer.

Disc Drop is its own game: its own name and visual identity (dark glass and glow), and some new mechanics (random back-face offsets per game). It is not a replica of any commercial product's branding or look.

## 2. Goals, non-goals, anti-goals

**Goals**
- Faithful rules: shared double-sided dials, hidden opponent side, the locked-dial rule, and instant loss for an out-of-order drop.
- A polished, smooth look in the chosen "glass and glow" style, with satisfying drop animations.
- Three game levels with a computer opponent that plays fair.
- Works on desktop and laptop first, and scales down to narrow phone and tablet screens.

**Non-goals (this version)**
- Online or local two-human play. A shared screen can't hide sides, and networking is out of scope.
- 4-player team play.
- Accounts, leaderboards, saved games, stats.
- Deployment or hosting setup. It builds as a static site; where it's hosted is decided later.
- Music.

**Anti-goals: these count as failure even if everything technically works**
- **A computer that cheats.** It must never use the player's hidden side.
- **Graphics and rules disagree.** A disc must never look like it dropped when the engine says it didn't, or the reverse. The instant-loss rule must be trustworthy.
- Janky dial dragging, or animations that stutter during play.
- Discs falling through so fast during a quick drag that the player can't follow what happened.

## 3. The board

All angles are **clock angles in the player's view**: 0° = 12 o'clock, increasing clockwise. The board is one physical object. Both faces share the same dial positions, exits and channels in these coordinates. Only the slots on each face differ.

### 3.1 Dials
Geometry is in board units (viewBox 576 × 830), taken from the rulebook diagram and mirrored to the player's side. It matches the approved mockup.

| Dial | Centre (x, y) | Radius | Slots (front face, at start) | Start arrow |
|---|---|---|---|---|
| 1 | (291, 190) | 62 | 1: 210° | 0° |
| 2 | (221, 315) | 76 | 3: 30°, 150°, 270° | 315° |
| 3 | (336, 410) | 62 | 2: 90°, 270° | 45° |
| 4 | (191, 500) | 90 | 4: 0°, 90°, 180°, 270° | 315° |
| 5 | (381, 590) | 100 | 5: 18° + k·72° | 45° |

- Slot starting angles are approximate readings from a line drawing **(builder's call to tune visually)**. Keep the slot counts and even spacing. Each dial's ▲ arrow starts aligned with the ▲ on the frame.
- The numbers printed on dial faces are decoration only.

### 3.2 Exits and links
A disc moves from dial A to dial B through a short channel. The exit angle on A comes from Steve. The entry angle on B points back towards A.

| Link | Exit on source (Steve's clock position) | Entry on target |
|---|---|---|
| 1 → 2 | 7 o'clock (210°) | direction to dial 1 (≈ 30°) |
| 2 → 3 | 4 o'clock (120°) | ≈ 300° |
| 2 → 4 | 6 o'clock (180°) | ≈ 0° |
| 3 → 4 | 7 o'clock (210°); built at 230° | ≈ 30°–60°; built at 65° |
| 3 → 5 | 5 o'clock (150°) | ≈ 330°; built at 349.5° |
| 4 → 5 | 4 o'clock (120°) | ≈ 300° |
| 5 → tray | 8 o'clock (240°) | tray |

Exit and entry angles live in one geometry config file. Steve's clock positions are approximate. The builder may nudge dial centres or angles (a few degrees) so each channel lines up visually, as long as the flow stays as above **(builder's call)**.

Changed 2026-12-21 after playtesting, at Steve's request: the 3 → 4 channel moved (exit 230°, entry 65°) so it slopes down towards dial 4 instead of running level, and the 3 → 5 entry moved to 349.5° so that channel is vertical.

Flow: chute(s) → 1 → 2 → {3, 4}; 3 → {4, 5}; 4 → 5; 5 → tray.

### 3.3 Chutes
- Each player has **two chutes** on their own face, left and right as *they* face the board, both feeding dial 1.
- In player-view coordinates: the **player's** left chute enters dial 1 at ≈ 315° and the right at ≈ 45°. The **computer's** left chute is physically on the player's right (≈ 45°) and its right is at ≈ 315°.
- Discs queue in a chute. The front disc drops into dial 1 when dial 1's slot on that face is empty and lined up with the chute entry.

### 3.4 Faces and offset
- Each dial is one piece. Rotating it by Δ rotates **both faces' slots** by Δ in player-view coordinates.
- Back-face slot angles = front-face slot angles + **δ** for that dial, in player-view coordinates. Slot spacing is identical on both faces. The back layout is the front layout **shifted, not mirrored**, and **δ is the only offset**: there is no extra fixed offset.
- **δ is randomised per dial, per game, within ±20°** (new to Disc Drop; the exact distribution is the builder's call, e.g. uniform).
- This was Steve's explicit choice. Because the faces stay close, gates often open for both players at once, and turning a dial for yourself frequently helps or hurts your opponent. That's intended. The AI still must not *read* the player's face, even though the close alignment means it could partly guess the player's gates from its own.
- Exits, entries and channels are at the same physical places on both faces.

### 3.5 Slots
- Each slot holds **one disc**. A disc travels with its slot as the dial turns.
- A disc only leaves a slot through an exit (or into the tray from dial 5). Discs never fall out of a slot anywhere else.
- An occupied target slot blocks a transfer. The disc waits in its current slot.

## 4. Rules engine

Pure TypeScript with no rendering dependencies, deterministic, and fully unit-tested. This is the single source of truth: rendering only animates what the engine reports.

### 4.1 State
Dial rotations, both faces' slot contents, both players' chutes (queues), both trays (ordered lists), the dial locked for the next mover, whose turn it is, each face's δ offsets, and the game status.

### 4.2 Transfers
- A transfer happens on a face when the source slot is within **±T** of the exit angle and an empty target slot is within ±T of the entry angle. Chute → dial 1 works the same way, with the chute as the source. T is tuned so a disc visibly fits **(builder's call; start around half the slot's angular width)**.
- Only one dial turns at a time, so every transfer involves the turning dial as source or target, or is a **cascade** set off by a disc arriving in a slot that's already lined up with the next exit.
- **Rotation is applied as a swept path in small steps** (e.g. ≤ 1°). After each step, resolve all transfers on both faces, including cascades, until nothing changes. A fast drag must give exactly the same result as a slow one along the same path.
- Each transfer is emitted as an **event** (face, disc, from, to, step index) that the renderer animates.

### 4.3 Turns
- A turn = grabbing one unlocked dial, rotating it **any amount, in either direction, back and forth as often as wanted**, and releasing.
- **Small nudges are allowed:** any rotation counts as a turn, however small, so a tiny defensive nudge is a legitimate move. Releasing with no net movement and no transfers doesn't count as a turn **(builder's call)**.
- After a turn, that dial becomes **locked for the opponent's next turn only**. The same rule applies to the computer.
- Who moves first is random, and announced **(builder's call)**.

### 4.4 Winning and losing
- Each disc has an owner, a colour and a number 1–5. Each colour must enter its owner's tray **1 → 5 in order**. In the 10-disc game the two colours may interleave freely.
- **Instant loss:** a disc enters a tray when it isn't the next expected number for its colour. This applies on either player's turn, mid-drag included. The game stops at that step.
- **Win:** the first player to get all their discs into their tray in order. This can also happen on the opponent's turn.
- If one swept step causes events for both players, resolve in this order: any out-of-order loss beats a win, and if both sides break the order in the same step, the player who turned the dial loses **(builder's call)**.
- **Draw:** if no disc reaches either tray for **30 turns in a row** (both players' turns counted), the game ends in a draw. The end screen shows "Draw: no progress for 30 turns". Show a quiet countdown in the HUD for the last 10 turns. The number 30 is the builder's call to tune in play-testing.

### 4.5 Levels

| Level | Discs per player | Chutes used | Loading order |
|---|---|---|---|
| Beginner | 5 (one colour) | left only | 1–5 in order |
| Normal | 10 (two colours × 1–5) | left: colour A, right: colour B | 1–5 in order per colour |
| Expert | 5 (one colour) | left only | **opponent's choice** |

- **Expert loading:** before the game, the player arranges the computer's 5 discs (drag to reorder, with a shuffle button). The computer arranges the player's. The computer picks an order that's hard to sort on this board, with some randomness. The method is the builder's call, e.g. scoring permutations by simulated difficulty.
- **Solvability (builder's call):** early in the build, check by simulation (solo, ignoring the opponent) whether all 120 orders of 5 discs can be sorted on this board. If any can't, the computer only picks orders that can be solved, and the Expert setup screen won't let the player give the computer an unsolvable order (it explains why and suggests an alternative).

## 5. Computer opponent

- **Information:** it knows its own face, all dial rotations (public, because the player can see every dial turn), the locked dial, both trays and the move history. It **never reads the player's face**. Enforce this in code, e.g. give the AI a separate observation object built from public and own-side state only.
- **Beginner:** avoids sweeps that would immediately lose its own game. On most turns (70%, `BEGINNER_GREEDY_CHANCE`) it plays Normal's one-move-ahead pick; otherwise a random unlocked dial and a plausible sweep. *(Changed 2026-12-21 after playtesting: a purely random Beginner never got a disc into its tray.)*
- **Normal:** looks one move ahead on its own side and scores candidate sweeps for progress (discs moved toward the tray in the right order, next-needed disc close to dropping, no loss).
- **Expert:** searches several moves ahead on its own side. It accounts for the player's possible dial turns, which also move its discs (e.g. average or worst case over the player's unlocked dials and sample sweeps). Search depth and time budget are the builder's call, as long as it stays responsive.
- **Candidate moves:** a set of sweeps per unlocked dial (e.g. targets every few degrees in both directions, plus some there-and-back sweeps), simulated with the real engine.
- Runs in a **Web Worker** so the UI never freezes.
- **Presentation:** a short "thinking" pause, then the chosen dial turns on screen at a human pace with easing (≈ 90–180°/s, builder's call), so the player can see the dial move and their own discs ride or drop.

## 6. Presentation

### 6.1 Visual style (chosen)
- **Modern glass and glow:** dark slate board with faint horizontal ribs, frosted-glass dials with glowing cyan rims, fine tick marks, the ▲ arrow on each dial and the frame, glowing slot edges, and short recessed glowing channels between dials.
- **Discs are glowing acrylic tokens:** a translucent puck with a bevelled rim, dotted (knurled) edge, specular highlight and engraved number. Cyan is the main colour, magenta the second (10-disc game).
- Proportions follow §3.1, so dials sit close together and channels are short.
- Reference: the approved mockup ("Glass & glow v2", acrylic option). Generator: `docs/mockups/glass_v2.py`.
- Bloom and glow, drop light trails and particle sparkles on landing are encouraged where they help **(builder's call)**.

### 6.2 What the player sees
- **Only their own face.** The computer's discs on the dials and in its chutes are never drawn.
- Every dial turn, including the computer's.
- The **locked dial**, clearly marked (e.g. dimmed rim and a lock glyph) with a "can't turn" cue if grabbed.
- A **computer tray panel** showing which of the computer's discs have reached its tray, in order.
- The player's own tray, chutes and discs.
- A turn indicator, a mute toggle, restart and back-to-menu buttons.

### 6.3 Disc motion
- While a disc rides a dial, it rotates with the slot.
- A transfer plays as a short accelerating drop along its channel into the target slot. A tray landing settles with a small bounce.
- Animations play in **event order**. If a fast drag produces events faster than they can be animated, the engine state stays correct and the renderer may briefly lag behind or compress animations, but it must never show anything the engine didn't do.

### 6.4 Screens
1. **Title / level select:** Beginner, Normal, Expert, each with a one-line description, plus "How to play".
2. **Expert setup:** arrange the computer's discs.
3. **Game.**
4. **End:** win, lose or draw with the reason (e.g. "Your 3 dropped before your 2"), then play again or go to the menu.
5. **How to play:** short illustrated rules.

### 6.5 Sound (builder's call)
Subtle effects only: dial ratchet ticks while turning, a channel "clack" on transfer, a tray thunk, and a soft sound when a computer disc lands in its tray (so the player "hears" the other side). Mute toggle. Use Web Audio synthesis or CC0 assets.

### 6.6 Controls and layout
- **Drag to rotate** with Pointer Events (mouse, touch and pen). The angle follows the pointer around the dial's centre. Release ends the turn.
- Only one dial can be grabbed at a time. Multi-touch is ignored beyond the first pointer.
- **Keyboard (builder's call):** keys 1–5 select a dial, arrow keys rotate it, Enter ends the turn.
- The board keeps its aspect ratio, sits centred with surrounding space on large screens, and scales down to fit narrow portrait screens. The HUD rearranges around it.
- Respect `prefers-reduced-motion` by shortening and simplifying effects (not the rules).
- Remember the mute setting and the last level chosen in `localStorage` **(builder's call)**.

## 7. Approaches considered

All three share the same TypeScript rules engine and Web Worker AI. They differ in rendering.

| | A: SVG / DOM | **B: PixiJS (chosen)** | C: Three.js 3D |
|---|---|---|---|
| Look | crisp, but basic glow | real bloom, trails, particles | true 3D glass and lighting |
| Smoothness | animated SVG filters stutter, especially on phones | steady 60 fps, phones included | heavier on phones |
| Effort | lowest | moderate | highest; 3D adds little to a game that only rotates |

**Chosen: B.** It's the cheapest route to the polished glass and glow look, and the mockup phase showed animated glow is where SVG struggles.

**Rejected:** a physics engine (e.g. Matter.js) for disc falls. It isn't deterministic enough for a rules-critical instant-loss mechanic, so drops are scripted animations driven by engine events.

## 8. Technology

- **TypeScript**, built with **Vite**, tested with **Vitest**.
- **PixiJS** (v8) for rendering. Glow and bloom from `pixi-filters` or custom shaders **(builder's call)**.
- Builder's call: UI for the menus and overlays (plain DOM with CSS, or Pixi), plus an end-to-end smoke test (e.g. Playwright).
- The output is a static site.

Suggested module boundaries:
- `engine/`: geometry config, state, sweep and transfer resolution, rules, events. No DOM.
- `ai/`: observation building (own side and public state only), move generation, the three levels, worker entry.
- `render/`: Pixi scene, dial, disc and channel visuals, event-driven animation queue.
- `ui/`: screens, HUD, input (pointer and keyboard), audio.

## 9. Testing priorities

1. Engine: transfers at exact tolerance edges; blocked transfers; cascades; chute feeding for both chutes and both faces; δ offsets; fast sweeps match slow sweeps along the same path; back-and-forth sweeps.
2. Rules: the lock rule for both players; out-of-order loss on the mover's own side and on the opponent's side mid-drag; win on the opponent's turn; same-step tie-break; draw after 30 turns with no tray arrivals (and the counter resetting on any arrival); 10-disc interleaving allowed and within-colour ordering enforced.
3. AI: never chooses the locked dial; its observation never contains the player's face (structural test); Beginner avoids immediate self-loss; Expert beats Beginner more often than not over many simulated games.
4. Seeded randomness (δ, first player, Expert loading, AI choices) so games can be reproduced in tests.

## 10. Left to the builder
Everything marked **(builder's call)** above, plus: exact tolerance T, step size, animation timings and easing, AI heuristics and search budgets, visual effect details within the chosen style, file and folder layout beyond the suggested modules, and dependency versions.
