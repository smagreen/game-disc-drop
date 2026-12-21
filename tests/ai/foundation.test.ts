import { describe, expect, it } from 'vitest'
import { cloneState, createEmptyState, createGame } from '../../src/engine'
import type { Disc, GameState, Num, Side } from '../../src/engine'
import { generateMoves } from '../../src/ai/moves'
import { observe, toSoloState } from '../../src/ai/observation'
import { score } from '../../src/ai/evaluate'
import { simulate } from '../../src/ai/simulate'

function midGame(): GameState {
  const s = createGame({ level: 'normal', seed: 3 })
  // Move some player discs onto dials, into the tray, leave the rest in chutes.
  s.faces.player[1][0] = s.chutes.player.left.shift() ?? null // pA1
  s.faces.player[3][0] = s.chutes.player.right.shift() ?? null // pB1
  const id = s.chutes.player.left.shift()
  if (id) s.trays.player.push(id) // pA2 (out of order is irrelevant here)
  s.faces.computer[2][1] = s.chutes.computer.left.shift() ?? null
  s.trays.computer.push(s.chutes.computer.right.shift() ?? '')
  s.toMove = 'computer'
  s.locked = 2
  return s
}

const KEYS = [
  'locked', 'level', 'me', 'myChutes', 'myDelta', 'myFace', 'myTray',
  'noProgressTurns', 'rotation', 'theirTrayCount',
].sort()

describe('observation', () => {
  it('never contains player discs', () => {
    const s = midGame()
    const o = observe(s, 'computer')
    expect(JSON.stringify(o)).not.toContain('"p')
    expect(Object.keys(o).sort()).toEqual(KEYS)
    expect(o.theirTrayCount).toBe(1)
    expect(o.myDelta).toEqual(s.delta)
    expect(o.myTray.map((d) => d.id)).toEqual(s.trays.computer)
  })

  it('player observation has zero delta and shares no references', () => {
    const s = midGame()
    const o = observe(s, 'player')
    expect(Object.values(o.myDelta)).toEqual([0, 0, 0, 0, 0])
    expect(JSON.stringify(o)).not.toContain('"id":"c')
    const id = s.trays.player[0]!
    o.myTray[0]!.n = 5
    expect(s.discs[id]!.n).not.toBe(5)
    o.rotation[1] = 99
    expect(s.rotation[1]).not.toBe(99)
  })

  it('solo state holds only my side', () => {
    const s = midGame()
    const solo = toSoloState(observe(s, 'computer'))
    expect(Object.keys(solo.discs).every((k) => k.startsWith('c'))).toBe(true)
    expect(solo.faces.player[2]).toEqual([null, null, null])
    expect(solo.chutes.player).toEqual({ left: [], right: [] })
    expect(solo.trays.player).toEqual([])
    expect(solo.faces.computer).toEqual(s.faces.computer)
    expect(solo.chutes.computer).toEqual(s.chutes.computer)
    expect(solo.delta).toEqual(s.delta)
    expect(solo.toMove).toBe('computer')
    expect(solo.locked).toBe(2)
    const p = toSoloState(observe(s, 'player'))
    expect(Object.values(p.delta)).toEqual([0, 0, 0, 0, 0])
    expect(p.toMove).toBe('player')
  })
})

describe('generateMoves', () => {
  it('excludes the locked dial and covers the other four', () => {
    const o = observe(midGame(), 'computer')
    const moves = generateMoves(o)
    expect(moves.some((m) => m.dial === 2)).toBe(false)
    expect(new Set(moves.map((m) => m.dial))).toEqual(new Set([1, 3, 4, 5]))
    expect(moves).toHaveLength(42 * 4)
    expect(moves[0]).toEqual({ dial: 1, path: [10] })
    expect(moves[35]).toEqual({ dial: 1, path: [-180] })
    expect(moves[36]).toEqual({ dial: 1, path: [30, -30] })
    expect(moves[41]).toEqual({ dial: 1, path: [-90, 90] })
  })
})

describe('simulate', () => {
  it('does not mutate its input', () => {
    const s = createGame({ level: 'beginner', seed: 1 })
    s.toMove = 'player'
    const before = cloneState(s)
    const { state, events } = simulate(s, 'player', { dial: 1, path: [105] })
    expect(s).toEqual(before)
    expect(events.length).toBeGreaterThan(0)
    expect(state.toMove).toBe('computer')
  })

  it('throws when it is not the side to move', () => {
    const s = createGame({ level: 'beginner', seed: 1 })
    const other: Side = s.toMove === 'player' ? 'computer' : 'player'
    expect(() => simulate(s, other, { dial: 1, path: [10] })).toThrow()
  })
})

function solo(place: (s: GameState, add: (n: Num, c?: 'A' | 'B') => string) => void): GameState {
  const s = createEmptyState()
  s.toMove = 'computer'
  const add = (n: Num, c: 'A' | 'B' = 'A'): string => {
    const d: Disc = { id: `c${c}${n}`, owner: 'computer', colour: c, n }
    s.discs[d.id] = d
    return d.id
  }
  place(s, add)
  return s
}

describe('score', () => {
  it('prefers the next-needed disc lower on the board', () => {
    const high = solo((s, add) => {
      s.faces.computer[2][0] = add(1)
    })
    const low = solo((s, add) => {
      s.faces.computer[5][0] = add(1)
    })
    const mid = solo((s, add) => {
      s.faces.computer[3][0] = add(1)
    })
    const chute = solo((s, add) => {
      s.chutes.computer.left = [add(1)]
    })
    const d4 = solo((s, add) => {
      s.faces.computer[4][0] = add(1)
    })
    expect(score(low, 'computer')).toBeGreaterThan(score(mid, 'computer'))
    expect(score(mid, 'computer')).toBeGreaterThan(score(high, 'computer'))
    expect(score(high, 'computer')).toBeGreaterThan(score(chute, 'computer'))
    expect(score(d4, 'computer')).toBe(score(mid, 'computer'))
  })

  it('values tray discs and penalises wrong discs in dial 5', () => {
    const base = solo((s, add) => {
      s.faces.computer[5][0] = add(1)
    })
    const withTray = solo((s, add) => {
      s.faces.computer[5][0] = add(2)
      s.trays.computer = [add(1)]
    })
    const wrong = solo((s, add) => {
      s.faces.computer[5][0] = add(1)
      s.faces.computer[5][1] = add(3)
    })
    expect(score(withTray, 'computer')).toBeGreaterThan(score(base, 'computer'))
    expect(score(wrong, 'computer')).toBeLessThan(score(base, 'computer'))
  })

  it('orders loss < playing < win, and draw is 0', () => {
    const playing = solo((s, add) => {
      s.faces.computer[5][0] = add(1)
      s.faces.computer[5][1] = add(3)
    })
    const win = cloneState(playing)
    win.status = { kind: 'over', winner: 'computer', reason: { type: 'allHome', side: 'computer' } }
    const loss = cloneState(playing)
    loss.status = { kind: 'over', winner: 'player', reason: { type: 'allHome', side: 'player' } }
    const draw = cloneState(playing)
    draw.status = { kind: 'over', winner: null, reason: { type: 'noProgress' } }
    expect(score(loss, 'computer')).toBeLessThan(score(playing, 'computer'))
    expect(score(playing, 'computer')).toBeLessThan(score(win, 'computer'))
    expect(score(draw, 'computer')).toBe(0)
    expect(score(win, 'player')).toBeLessThan(score(playing, 'player'))
  })
})
