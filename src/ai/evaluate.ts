import { BOARD, angDiff, expectedNext, slotAngle } from '../engine'
import type { Colour, DialId, GameState, Side } from '../engine'

export const WIN_SCORE = 1_000_000
/** Value of each correctly placed tray disc. */
export const TRAY_DISC_VALUE = 100
/**
 * Progress for the next-needed disc of a colour by dial (a chute disc is worth 0).
 * Every link goes to a higher-numbered dial, so steps of 10 make each transfer
 * (and the tray, at TRAY_DISC_VALUE) worth more than full alignment before it.
 */
export const DIAL_PROGRESS: Record<DialId, number> = { 1: 10, 2: 20, 3: 30, 4: 40, 5: 50 }
/** Risk per wrong-number disc waiting in dial 5 (it may fall into the tray). */
export const WRONG_IN_DIAL5_RISK = 35
/** Alignment bonuses fall off linearly to 0 at this many degrees from the target angle. */
export const ALIGN_WINDOW_DEG = 45
/** Max bonus as a next-needed disc's slot nears its dial's nearest exit. */
export const EXIT_ALIGN_VALUE = 6
/**
 * Max extra bonus as the downstream dial's nearest empty slot nears the
 * matching entry (the tray always counts as open). Scaled by exit closeness.
 * EXIT + ENTRY (9) stays below the smallest DIAL_PROGRESS step of any link
 * (10), and below TRAY_DISC_VALUE - DIAL_PROGRESS[5], so a real transfer always
 * beats sitting aligned.
 */
export const ENTRY_ALIGN_VALUE = 3

const COLOURS: readonly Colour[] = ['A', 'B']

export function score(s: GameState, side: Side): number {
  if (s.status.kind === 'over') {
    if (s.status.winner === null) return 0
    return s.status.winner === side ? WIN_SCORE : -WIN_SCORE
  }
  let progress = s.trays[side].length * TRAY_DISC_VALUE
  let risk = 0

  const need: Record<Colour, number | null> = { A: null, B: null }
  for (const c of COLOURS) need[c] = expectedNext(s, side, c)

  const dialOf = new Map<string, DialId>()
  for (const dial of [1, 2, 3, 4, 5] as const) {
    for (const id of s.faces[side][dial]) if (id !== null) dialOf.set(id, dial)
  }
  for (const [id, dial] of dialOf) {
    const d = s.discs[id]
    if (!d) continue
    if (need[d.colour] === d.n) progress += DIAL_PROGRESS[dial] + alignment(s, side, dial, id)
    else if (dial === 5) risk += WRONG_IN_DIAL5_RISK
  }
  return progress - risk
}

/** 1 at 0° apart, falling linearly to 0 at ALIGN_WINDOW_DEG and beyond. */
const closeness = (a: number, b: number): number =>
  Math.max(0, 1 - angDiff(a, b) / ALIGN_WINDOW_DEG)

/**
 * Setup value of a next-needed disc: how close its slot is to the nearest exit
 * of its dial, and how close the downstream dial has an empty slot to that
 * exit's entry. Rewards the aligning moves that a transfer needs first.
 */
function alignment(s: GameState, side: Side, dial: DialId, id: string): number {
  const slot = s.faces[side][dial].indexOf(id)
  const at = slotAngle(s, side, dial, slot)
  let exitBest = 0
  let entryBest = 0
  const consider = (exit: number, entry: () => number): void => {
    const c = closeness(at, exit)
    if (c > exitBest) {
      exitBest = c
      entryBest = entry()
    }
  }
  if (dial === 5) consider(BOARD.trayExit, () => 1)
  for (const link of BOARD.links) {
    if (link.from !== dial) continue
    consider(link.exit, () => {
      let best = 0
      s.faces[side][link.to].forEach((occupant, i) => {
        if (occupant === null) {
          best = Math.max(best, closeness(slotAngle(s, side, link.to, i), link.entry))
        }
      })
      return best
    })
  }
  return exitBest * (EXIT_ALIGN_VALUE + ENTRY_ALIGN_VALUE * entryBest)
}
