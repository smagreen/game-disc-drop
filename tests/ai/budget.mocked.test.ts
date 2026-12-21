import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGame, createRng } from '../../src/engine'
import type { Move } from '../../src/ai/moves'

// Count how many moves Expert simulates, to see where it stops.
const simulated: number[] = []
vi.mock('../../src/ai/simulate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/ai/simulate')>()
  return {
    ...actual,
    simulateMoves: (...args: Parameters<typeof actual.simulateMoves>) => {
      simulated.push(args[2].length)
      return actual.simulateMoves(...args)
    },
  }
})

const { chooseMove } = await import('../../src/ai/levels')
const { generateMoves } = await import('../../src/ai/moves')
const { observe } = await import('../../src/ai/observation')
const { simulate } = await import('../../src/ai/simulate')

afterEach(() => {
  vi.restoreAllMocks()
})

describe('chooseExpert budget', () => {
  it('stops ranking one-move candidates once the deadline passes, and still moves', () => {
    const s = createGame({ level: 'beginner', seed: 3 })
    const o = observe(s, s.toMove)
    const all: Move[] = generateMoves(o)
    // Every clock read is a second later, so the 50 ms budget is gone after the first.
    let t = 0
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 1000))
    simulated.length = 0

    const m = chooseMove(o, 'expert', createRng(1), 50)

    const total = simulated.reduce((a, b) => a + b, 0)
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThan(all.length)
    expect(m.dial).not.toBe(s.locked)
    // what it ranked is still a counted move
    expect(simulate(s, s.toMove, m).state.toMove).not.toBe(s.toMove)
  })
})
