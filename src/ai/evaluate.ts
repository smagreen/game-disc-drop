import { expectedNext } from '../engine'
import type { Colour, DialId, GameState, Side } from '../engine'

export const WIN_SCORE = 1_000_000
/** Value of each correctly placed tray disc. */
export const TRAY_DISC_VALUE = 100
/** Progress for the next-needed disc of a colour by dial (a chute disc is worth 0). */
export const DIAL_PROGRESS: Record<DialId, number> = { 1: 10, 2: 20, 3: 30, 4: 30, 5: 40 }
/** Risk per wrong-number disc waiting in dial 5 (it may fall into the tray). */
export const WRONG_IN_DIAL5_RISK = 35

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
    if (need[d.colour] === d.n) progress += DIAL_PROGRESS[dial]
    else if (dial === 5) risk += WRONG_IN_DIAL5_RISK
  }
  return progress - risk
}
