import { applyRotation, createGame, endTurn, startTurn } from '../../src/engine'
import type { GameState, Level, Rng, Side } from '../../src/engine'
import { chooseMove } from '../../src/ai/levels'
import { observe } from '../../src/ai/observation'

export const MAX_TURNS = 400

export interface Seat {
  level: Level
  rng: Rng
  budgetMs?: number
}

/**
 * Plays one game through the real engine. Each AI is given only
 * `observe(state, side)`, never the state itself.
 */
export function playGame(
  game: { level: Level; seed: number },
  seats: Record<Side, Seat>,
): { state: GameState; turns: number } {
  const state = createGame(game)
  let turns = 0
  while (state.status.kind === 'playing' && turns < MAX_TURNS) {
    const side = state.toMove
    const seat = seats[side]
    const m = chooseMove(observe(state, side), seat.level, seat.rng, seat.budgetMs)
    startTurn(state, m.dial)
    for (const seg of m.path) {
      if (state.status.kind !== 'playing') break
      applyRotation(state, seg)
    }
    endTurn(state)
    turns++
  }
  return { state, turns }
}
