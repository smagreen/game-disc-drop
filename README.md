# Disc Drop

A browser game of hidden gates and falling discs. Turn the shared, double-sided dials to guide your numbered discs into the tray in order, while the computer does the same on the side you can't see.

- Design: [`docs/superpowers/specs/2026-12-21-disc-drop-design.md`](docs/superpowers/specs/2026-12-21-disc-drop-design.md)
- Mockup generator: [`docs/mockups/`](docs/mockups/)
- Handoff and known issues: [`docs/HANDOFF.md`](docs/HANDOFF.md)

## Run it

```
npm install
npm run dev          # dev server with hot reload
npm test             # fast unit tests
npm run test:slow    # slow simulation suites
npm run e2e          # Playwright smoke test (builds in test mode, serves on port 5300)
npm run build        # typecheck + production build into dist/
```

The first `npm run e2e` may need `npx playwright install chromium`. The e2e build uses `--mode test`, which exposes a `window.__discDrop` hook; production builds never contain it.

## How to play

Five dials, each with a front and back face, are shared by both players. You see only your own face; the computer plays the same board on the side you can't see. Drag a dial to turn it: discs resting in its slots drop through the gates they pass and fall down to the next dial, and eventually into a tray. A turn is one dial, turned as far as you like in either direction; the dial you just used is locked for your opponent's next turn. Get all your discs into your tray in numbered order, 1 to 5, before the computer does. Putting a disc in out of order loses, and 30 turns in a row with no disc reaching a tray is a draw. Keys 1-5 pick a dial and the arrow keys turn it.

## Levels

- **Beginner:** 5 discs in the left chute, loaded 1 to 5.
- **Normal:** 10 discs, cyan in the left chute and magenta in the right, each loaded 1 to 5.
- **Expert:** 5 discs in the left chute, in an order your opponent chooses (and you choose the computer's).

Design: [`docs/superpowers/specs/2026-12-21-disc-drop-design.md`](docs/superpowers/specs/2026-12-21-disc-drop-design.md)

Status: all three levels, HUD and sound are playable; Playwright smoke test covers desktop and phone viewports.
