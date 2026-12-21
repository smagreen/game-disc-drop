import { BOARD } from './geometry'
import type { Geometry } from './geometry'
import { resolveTransfers } from './resolve'
import type { TransferEvent } from './resolve'
import { checkDraw, judgeStep } from './rules'
import type { GameState, Status } from './state'
import type { DialId, Side } from './types'

export type GameEvent = TransferEvent | { type: 'gameOver'; step: number; status: Status }

/** Wrapped so TS does not narrow s.status across mutating calls. */
function isOver(s: GameState): boolean {
  return s.status.kind === 'over'
}

export function canTurn(s: GameState, side: Side, dial: DialId): boolean {
  return (
    s.status.kind === 'playing' &&
    s.active === null &&
    s.toMove === side &&
    s.locked !== dial
  )
}

export function startTurn(s: GameState, dial: DialId): void {
  if (!canTurn(s, s.toMove, dial)) throw new Error(`cannot turn dial ${dial}`)
  s.active = { dial, startRotation: s.rotation[dial], transfers: 0, trayArrivals: 0 }
}

/** Grid sample angles k * step in (a, b], in the direction of travel. */
function sweepAngles(a: number, b: number, step: number): number[] {
  const out: number[] = []
  if (b > a) {
    for (let k = Math.floor(a / step) + 1; k * step <= b; k++) out.push(k * step)
  } else {
    for (let k = Math.ceil(a / step) - 1; k * step >= b; k--) out.push(k * step)
  }
  return out
}

export function applyRotation(
  s: GameState,
  deltaDeg: number,
  geo: Geometry = BOARD,
): GameEvent[] {
  if (isOver(s)) return []
  const active = s.active
  if (!active) throw new Error('no active turn')
  if (deltaDeg === 0) return []

  const dial = active.dial
  const mover = s.toMove
  const events: GameEvent[] = []
  const target = s.rotation[dial] + deltaDeg
  for (const angle of sweepAngles(s.rotation[dial], target, geo.step)) {
    s.rotation[dial] = angle
    s.stepCounter++
    const transfers = resolveTransfers(s, geo)
    active.transfers += transfers.length
    events.push(...transfers)
    judgeStep(s, transfers, mover)
    if (isOver(s)) {
      events.push({ type: 'gameOver', step: s.stepCounter, status: s.status })
      return events
    }
  }
  // Off-grid end point: rest there without resolving, so drags stay path-independent.
  s.rotation[dial] = target
  return events
}

export function endTurn(s: GameState): { counted: boolean } {
  const active = s.active
  if (!active) throw new Error('no active turn')
  s.active = null
  if (isOver(s)) return { counted: false }
  // Tolerant compare: an off-grid there-and-back (r + 30 - 30) is not exactly r in floats.
  if (Math.abs(s.rotation[active.dial] - active.startRotation) < 1e-9 && active.transfers === 0) {
    return { counted: false }
  }
  s.locked = active.dial
  s.toMove = s.toMove === 'player' ? 'computer' : 'player'
  s.noProgressTurns = active.trayArrivals > 0 ? 0 : s.noProgressTurns + 1
  checkDraw(s)
  return { counted: true }
}
