import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/engine'
import type { Side } from '../../src/engine'
import { MAX_TURNS, playGame } from './play'
import type { Seat } from './play'

const GAMES = 20

describe('match', () => {
  it(`expert beats beginner over ${GAMES} seeded games`, { timeout: 900_000 }, () => {
    let wins = 0
    let losses = 0
    let draws = 0
    const t0 = performance.now()
    for (let g = 0; g < GAMES; g++) {
      const expertSide: Side = g % 2 === 0 ? 'player' : 'computer'
      const beginnerSide: Side = expertSide === 'player' ? 'computer' : 'player'
      const seats = {
        [expertSide]: { level: 'expert', rng: createRng(1000 + g) },
        [beginnerSide]: { level: 'beginner', rng: createRng(2000 + g) },
      } as Record<Side, Seat>
      const { state, turns } = playGame({ level: 'beginner', seed: g + 1 }, seats)
      expect(state.status.kind).toBe('over')
      expect(turns).toBeLessThanOrEqual(MAX_TURNS)
      if (state.status.kind !== 'over') continue
      if (state.status.winner === expertSide) wins++
      else if (state.status.winner === beginnerSide) losses++
      else draws++
    }
    const secs = ((performance.now() - t0) / 1000).toFixed(1)
    console.log(`expert vs beginner: ${wins}W ${losses}L ${draws}D in ${secs}s`)
    expect(wins).toBeGreaterThan(losses)
  })
})
