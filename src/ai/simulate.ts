import { applyRotation, cloneState, endTurn, startTurn } from '../engine'
import type { GameEvent, GameState, Side } from '../engine'
import type { Move } from './moves'

/** Plays `m` for `side` on a clone; the input state is never mutated. */
export function simulate(
  s: GameState,
  side: Side,
  m: Move,
): { state: GameState; events: GameEvent[] } {
  const state = cloneState(s)
  if (state.toMove !== side) throw new Error(`not ${side}'s turn`)
  startTurn(state, m.dial)
  const events: GameEvent[] = []
  for (const seg of m.path) {
    if (state.status.kind === 'over') break
    events.push(...applyRotation(state, seg))
  }
  endTurn(state)
  return { state, events }
}

/**
 * Same results as calling `simulate` on each move, in the same order, but
 * single-segment moves on one dial and direction share one sweep: the state
 * at each requested angle is cloned off the sweep and its turn ended there.
 * Exact because a sweep visits the same grid points whether or not it is split.
 */
export function simulateMoves(
  s: GameState,
  side: Side,
  moves: readonly Move[],
): { move: Move; state: GameState }[] {
  if (s.toMove !== side) throw new Error(`not ${side}'s turn`)
  const out = new Array<{ move: Move; state: GameState }>(moves.length)
  const sweeps = new Map<string, number[]>()
  moves.forEach((m, i) => {
    const seg = m.path[0]
    if (m.path.length !== 1 || seg === undefined || seg === 0) {
      out[i] = { move: m, state: simulate(s, side, m).state }
      return
    }
    const key = `${m.dial}${seg > 0 ? '+' : '-'}`
    const list = sweeps.get(key) ?? []
    list.push(i)
    sweeps.set(key, list)
  })
  for (const idxs of sweeps.values()) {
    idxs.sort((a, b) => Math.abs(moves[a]!.path[0]!) - Math.abs(moves[b]!.path[0]!))
    const first = moves[idxs[0]!]!
    const state = cloneState(s)
    startTurn(state, first.dial)
    let at = 0
    for (const i of idxs) {
      const m = moves[i]!
      const target = m.path[0]!
      if (state.status.kind !== 'over') applyRotation(state, target - at)
      at = target
      const snap = cloneState(state)
      endTurn(snap)
      out[i] = { move: m, state: snap }
    }
  }
  return out
}
