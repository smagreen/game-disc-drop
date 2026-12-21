import { describe, expect, it } from 'vitest'
import { createEmptyState, createGame, createRng } from '../../src/engine'
import type { DialId, Disc, GameState, Level, Num } from '../../src/engine'
import { chooseMove } from '../../src/ai/levels'
import { generateMoves } from '../../src/ai/moves'
import { observe, toSoloState } from '../../src/ai/observation'
import { simulate } from '../../src/ai/simulate'
import { playGame } from './play'

const LEVELS: readonly Level[] = ['beginner', 'normal', 'expert']

/** A seeded mid-game state: a few random real moves from a fresh game. */
function seededState(seed: number): GameState {
  const rng = createRng(seed)
  let s = createGame({ level: rng.pick<Level>(['beginner', 'normal']), seed })
  const turns = rng.int(0, 8)
  for (let i = 0; i < turns && s.status.kind === 'playing'; i++) {
    const m = rng.pick(generateMoves(observe(s, s.toMove)))
    s = simulate(s, s.toMove, m).state
  }
  return s
}

/** A player-side state with only player discs, toMove = player. */
function playerState(place: (s: GameState, add: (n: Num) => string) => void): GameState {
  const s = createEmptyState()
  s.level = 'beginner'
  s.toMove = 'player'
  const add = (n: Num): string => {
    const d: Disc = { id: `pA${n}`, owner: 'player', colour: 'A', n }
    s.discs[d.id] = d
    return d.id
  }
  place(s, add)
  return s
}

const lost = (s: GameState): boolean =>
  s.status.kind === 'over' && s.status.winner !== 'player'

describe('chooseMove', () => {
  it('each level returns a move on an unlocked dial', () => {
    let checked = 0
    for (let seed = 1; seed <= 50; seed++) {
      const s = seededState(seed)
      if (s.status.kind !== 'playing') continue
      const o = observe(s, s.toMove)
      for (const level of LEVELS) {
        const m = chooseMove(o, level, createRng(seed), 20)
        expect([1, 2, 3, 4, 5]).toContain(m.dial)
        expect(m.dial).not.toBe(s.locked)
        expect(m.path.length).toBeGreaterThan(0)
      }
      checked++
    }
    expect(checked).toBeGreaterThan(40)
  }, 60_000)

  it('beginner avoids an immediate self-loss when a safe move exists', () => {
    // Wrong numbers sit on dial 5; turning it far enough drops one into the tray.
    const s = playerState((st, add) => {
      st.chutes.player.left = [add(1)]
      st.faces.player[5] = [add(2), add(3), add(4), null, add(5)]
    })
    const o = observe(s, 'player')
    const solo = toSoloState(o)
    const losing = generateMoves(o).filter((m) => lost(simulate(solo, 'player', m).state))
    expect(losing.length).toBeGreaterThan(10)
    expect(losing.every((m) => m.dial === 5)).toBe(true)
    for (let seed = 1; seed <= 100; seed++) {
      const m = chooseMove(o, 'beginner', createRng(seed))
      expect(lost(simulate(s, 'player', m).state)).toBe(false)
    }
  })

  it('normal takes an immediate correct tray drop when available', () => {
    const s = playerState((st, add) => {
      st.chutes.player.left = [add(2), add(3), add(4), add(5)]
      st.faces.player[5][2] = add(1) // at 162°, +78° brings it to the tray exit
    })
    for (let seed = 1; seed <= 10; seed++) {
      const m = chooseMove(observe(s, 'player'), 'normal', createRng(seed))
      const after = simulate(s, 'player', m).state
      expect(after.trays.player).toEqual(['pA1'])
      expect(after.status.kind).toBe('playing')
    }
  })

  it('chooseExpert honours budgetMs', () => {
    for (const seed of [2, 5, 9]) {
      const s = seededState(seed)
      const o = observe(s, s.toMove)
      const t0 = performance.now()
      const m = chooseMove(o, 'expert', createRng(seed), 50)
      const took = performance.now() - t0
      expect(took).toBeLessThan(150)
      expect(m.dial).not.toBe(s.locked)
    }
  })

  it('never picks a move that is not counted as a turn', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const s = seededState(seed)
      if (s.status.kind !== 'playing') continue
      for (const level of LEVELS) {
        const m = chooseMove(observe(s, s.toMove), level, createRng(seed), 20)
        const after = simulate(s, s.toMove, m).state
        if (after.status.kind === 'playing') expect(after.toMove).not.toBe(s.toMove)
      }
    }
  }, 30_000)

  it('respects the locked dial', () => {
    const s = seededState(4)
    s.locked = 5 as DialId
    for (const level of LEVELS) {
      expect(chooseMove(observe(s, s.toMove), level, createRng(1), 20).dial).not.toBe(5)
    }
  })

  it('normal self-play gets discs into a tray', { timeout: 60_000 }, () => {
    let trayDiscs = 0
    for (let g = 0; g < 4; g++) {
      const { state } = playGame(
        { level: 'beginner', seed: 100 + g },
        {
          player: { level: 'normal', rng: createRng(300 + g) },
          computer: { level: 'normal', rng: createRng(400 + g) },
        },
      )
      expect(state.status.kind).toBe('over')
      trayDiscs += state.trays.player.length + state.trays.computer.length
    }
    expect(trayDiscs).toBeGreaterThan(0)
  })

  // Playtest bug: a purely random Beginner never got a disc into its tray before the 30-turn draw.
  it('beginner computer scores against a beginner opponent', { timeout: 60_000 }, () => {
    let gamesScored = 0
    for (let g = 0; g < 4; g++) {
      const { state } = playGame(
        { level: 'beginner', seed: 100 + g },
        {
          player: { level: 'beginner', rng: createRng(500 + g) },
          computer: { level: 'beginner', rng: createRng(600 + g) },
        },
      )
      expect(state.status.kind).toBe('over')
      if (state.trays.computer.length > 0) gamesScored++
    }
    expect(gamesScored).toBeGreaterThanOrEqual(3)
  })
})
