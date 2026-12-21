import { describe, expect, it } from 'vitest'
import { cloneState, createEmptyState, createGame, slotAngle } from '../../src/engine/state'
import type { DialId, Side } from '../../src/engine/types'

const DIALS: DialId[] = [1, 2, 3, 4, 5]
const SIDES: Side[] = ['player', 'computer']

describe('createGame', () => {
  it('beginner: left chute 1-5 colour A, right empty', () => {
    const s = createGame({ level: 'beginner', seed: 1 })
    for (const side of SIDES) {
      expect(s.chutes[side].left).toEqual([1, 2, 3, 4, 5].map((n) => `${side[0]}A${n}`))
      expect(s.chutes[side].right).toEqual([])
    }
  })

  it('normal: left A1-A5, right B1-B5', () => {
    const s = createGame({ level: 'normal', seed: 1 })
    for (const side of SIDES) {
      expect(s.chutes[side].left).toEqual([1, 2, 3, 4, 5].map((n) => `${side[0]}A${n}`))
      expect(s.chutes[side].right).toEqual([1, 2, 3, 4, 5].map((n) => `${side[0]}B${n}`))
    }
    expect(Object.keys(s.discs)).toHaveLength(20)
    expect(s.discs['cB1']).toEqual({ id: 'cB1', owner: 'computer', colour: 'B', n: 1 })
  })

  it('expert: uses supplied orders', () => {
    const s = createGame({
      level: 'expert',
      seed: 1,
      playerOrder: [3, 1, 2, 5, 4],
      computerOrder: [5, 4, 3, 2, 1],
    })
    expect(s.chutes.player.left).toEqual(['pA3', 'pA1', 'pA2', 'pA5', 'pA4'])
    expect(s.chutes.computer.left).toEqual(['cA5', 'cA4', 'cA3', 'cA2', 'cA1'])
    expect(s.chutes.player.right).toEqual([])
  })

  it('expert: throws on missing or invalid orders', () => {
    const ok = [1, 2, 3, 4, 5] as const
    expect(() => createGame({ level: 'expert', seed: 1 })).toThrow()
    expect(() => createGame({ level: 'expert', seed: 1, playerOrder: [...ok] })).toThrow()
    expect(() => createGame({ level: 'expert', seed: 1, computerOrder: [...ok] })).toThrow()
    expect(() =>
      createGame({ level: 'expert', seed: 1, playerOrder: [1, 1, 2, 3, 4], computerOrder: [...ok] }),
    ).toThrow()
    expect(() =>
      createGame({ level: 'expert', seed: 1, playerOrder: [...ok], computerOrder: [1, 2, 3, 4] }),
    ).toThrow()
  })

  it('deltas in range and deterministic per seed', () => {
    const a = createGame({ level: 'normal', seed: 7 })
    const b = createGame({ level: 'normal', seed: 7 })
    for (const d of DIALS) {
      expect(a.delta[d]).toBeGreaterThanOrEqual(-20)
      expect(a.delta[d]).toBeLessThanOrEqual(20)
    }
    expect(a.delta).toEqual(b.delta)
    expect(a.toMove).toBe(b.toMove)
  })

  it('both toMove values occur over 200 seeds', () => {
    const seen = new Set<Side>()
    for (let i = 0; i < 200; i++) seen.add(createGame({ level: 'beginner', seed: i }).toMove)
    expect(seen.size).toBe(2)
  })

  it('initial state is clean', () => {
    const s = createGame({ level: 'normal', seed: 3 })
    for (const side of SIDES) {
      expect(s.trays[side]).toEqual([])
      for (const d of DIALS) {
        expect(s.faces[side][d]).toHaveLength(createEmptyState().faces[side][d].length)
        expect(s.faces[side][d].every((x) => x === null)).toBe(true)
      }
    }
    for (const d of DIALS) expect(s.rotation[d]).toBe(0)
    expect(s.locked).toBeNull()
    expect(s.noProgressTurns).toBe(0)
    expect(s.active).toBeNull()
    expect(s.stepCounter).toBe(0)
    expect(s.status).toEqual({ kind: 'playing' })
  })
})

describe('createEmptyState', () => {
  it('has no discs, zero rotation and delta, player to move', () => {
    const s = createEmptyState()
    expect(s.discs).toEqual({})
    expect(s.toMove).toBe('player')
    for (const d of DIALS) {
      expect(s.rotation[d]).toBe(0)
      expect(s.delta[d]).toBe(0)
    }
    expect(s.faces.player[2]).toHaveLength(3)
    expect(s.faces.computer[5]).toHaveLength(5)
  })
})

describe('slotAngle', () => {
  it('base angle', () => {
    expect(slotAngle(createEmptyState(), 'player', 1, 0)).toBe(210)
  })
  it('adds delta for the computer only', () => {
    const s = createEmptyState()
    s.delta[1] = 7
    expect(slotAngle(s, 'computer', 1, 0)).toBe(217)
    expect(slotAngle(s, 'player', 1, 0)).toBe(210)
  })
  it('adds rotation', () => {
    const s = createEmptyState()
    s.rotation[2] = 100
    expect(slotAngle(s, 'player', 2, 0)).toBe(130)
  })
  it('normalises into [0, 360)', () => {
    const s = createEmptyState()
    s.rotation[4] = 350
    s.delta[4] = -20
    expect(slotAngle(s, 'computer', 4, 0)).toBe(330)
    s.rotation[4] = -10
    expect(slotAngle(s, 'player', 4, 0)).toBe(350)
  })
})

describe('cloneState', () => {
  it('deep copies', () => {
    const s = createGame({ level: 'normal', seed: 5 })
    const c = cloneState(s)
    expect(c).toEqual(s)
    c.rotation[1] = 99
    c.delta[2] = 99
    c.faces.player[2][0] = 'pA1'
    c.chutes.player.left.pop()
    c.trays.computer.push('x')
    c.discs['pA1']!.n = 5
    c.status = { kind: 'over', winner: null, reason: { type: 'noProgress' } }
    expect(s.rotation[1]).toBe(0)
    expect(s.delta[2]).not.toBe(99)
    expect(s.faces.player[2][0]).toBeNull()
    expect(s.chutes.player.left).toHaveLength(5)
    expect(s.trays.computer).toEqual([])
    expect(s.discs['pA1']!.n).toBe(1)
    expect(s.status.kind).toBe('playing')
  })
})
