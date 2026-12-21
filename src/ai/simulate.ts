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
