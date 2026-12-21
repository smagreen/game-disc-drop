import type { TransferEvent } from './resolve'
import type { EndReason, GameState } from './state'
import type { Colour, Num, Side } from './types'

const NUMS: readonly Num[] = [1, 2, 3, 4, 5]
export const DRAW_AFTER_TURNS = 30

/** Lowest number of `colour` that `side` still needs in its tray, or null once complete. */
export function expectedNext(s: GameState, side: Side, colour: Colour): Num | null {
  return nextFor(s, s.trays[side], colour)
}

function nextFor(s: GameState, tray: readonly string[], colour: Colour): Num | null {
  const held = new Set<number>()
  for (const id of tray) {
    const d = s.discs[id]
    if (d && d.colour === colour) held.add(d.n)
  }
  return NUMS.find((n) => !held.has(n)) ?? null
}

interface Violation {
  side: Side
  disc: string
  expected: Num
}

function over(s: GameState, winner: Side | null, reason: EndReason): void {
  s.status = { kind: 'over', winner, reason }
}

const other = (side: Side): Side => (side === 'player' ? 'computer' : 'player')

/**
 * Judge one resolved step. `resolveTransfers` has already pushed this step's
 * arrivals onto the trays. Violations beat completion; if both sides violate,
 * or both complete, the mover decides (loses / wins respectively).
 */
export function judgeStep(s: GameState, events: TransferEvent[], mover: Side): void {
  if (s.status.kind === 'over') return
  const arrivals = events.filter((e) => e.to.kind === 'tray')
  if (s.active) s.active.trayArrivals += arrivals.length
  if (arrivals.length === 0) return

  // Rebuild each tray as it stood before this step, then replay arrivals in order.
  const arrived = new Set(arrivals.map((e) => e.disc))
  const trays: Record<Side, string[]> = {
    player: s.trays.player.filter((id) => !arrived.has(id)),
    computer: s.trays.computer.filter((id) => !arrived.has(id)),
  }
  const firstViolation: Partial<Record<Side, Violation>> = {}
  for (const e of arrivals) {
    const side = e.to.kind === 'tray' ? e.to.side : e.side
    const disc = s.discs[e.disc]
    if (!disc) throw new Error(`judgeStep: unknown disc ${e.disc}`)
    const expected = nextFor(s, trays[side], disc.colour)
    if (expected !== disc.n && expected !== null && !firstViolation[side]) {
      firstViolation[side] = { side, disc: e.disc, expected }
    }
    trays[side].push(e.disc)
  }

  const loser: Side | null = firstViolation[mover]
    ? mover
    : firstViolation[other(mover)]
      ? other(mover)
      : null
  const v = loser && firstViolation[loser]
  if (loser && v) {
    over(s, other(loser), { type: 'outOfOrder', side: loser, disc: v.disc, expected: v.expected })
    return
  }

  const owned = (side: Side): number =>
    Object.values(s.discs).filter((d) => d.owner === side).length
  // Deliberate: a side with no discs cannot win (supports solo simulations, e.g. the AI in Task 7).
  const home = (side: Side): boolean => owned(side) > 0 && s.trays[side].length === owned(side)
  const winner = home(mover) ? mover : home(other(mover)) ? other(mover) : null
  if (winner) over(s, winner, { type: 'allHome', side: winner })
}

export function checkDraw(s: GameState): void {
  if (s.status.kind === 'over') return
  if (s.noProgressTurns >= DRAW_AFTER_TURNS) over(s, null, { type: 'noProgress' })
}
