import { describe, expect, it } from 'vitest'
import { createEmptyState, createGame } from '../../src/engine/state'
import type { GameState } from '../../src/engine/state'
import { applyRotation, canTurn, endTurn, startTurn } from '../../src/engine/turn'
import type { GameEvent } from '../../src/engine/turn'

function fresh(seed = 7): GameState {
  const s = createGame({ level: 'beginner', seed })
  s.toMove = 'player'
  return s
}

const strip = (evs: GameEvent[]) => evs.map((e) => ({ ...e, step: 0 }))
const noStep = (s: GameState) => ({ ...s, stepCounter: 0 })

describe('turn', () => {
  it('fast equals slow', () => {
    const fast = fresh()
    startTurn(fast, 1)
    const fastEv = applyRotation(fast, 200)
    const slow = fresh()
    startTurn(slow, 1)
    const slowEv: GameEvent[] = []
    for (let i = 0; i < 200; i++) slowEv.push(...applyRotation(slow, 1))
    expect(noStep(slow)).toEqual(noStep(fast))
    expect(strip(slowEv)).toEqual(strip(fastEv))
    expect(fastEv.length).toBeGreaterThan(0)
  })

  it('back and forth', () => {
    const s = fresh()
    startTurn(s, 1)
    const ev1 = applyRotation(s, 105)
    expect(ev1.some((e) => e.type === 'transfer' && e.from.kind === 'chute')).toBe(true)
    expect(s.faces.player[1][0]).not.toBeNull()
    const ev2 = applyRotation(s, -105)
    expect(
      ev2.some(
        (e) =>
          e.type === 'transfer' &&
          e.from.kind === 'slot' &&
          e.from.dial === 1 &&
          e.to.kind === 'slot' &&
          e.to.dial === 2,
      ),
    ).toBe(true)
  })

  it('lock', () => {
    const s = fresh()
    startTurn(s, 3)
    applyRotation(s, 40)
    expect(endTurn(s)).toEqual({ counted: true })
    expect(canTurn(s, 'computer', 3)).toBe(false)
    expect(canTurn(s, 'computer', 2)).toBe(true)
    startTurn(s, 2)
    applyRotation(s, 40)
    endTurn(s)
    expect(canTurn(s, 'player', 3)).toBe(true)
    expect(canTurn(s, 'player', 2)).toBe(false)
  })

  it('no-op release', () => {
    const s = fresh()
    s.locked = 4
    startTurn(s, 3)
    applyRotation(s, 30)
    applyRotation(s, -30)
    expect(endTurn(s)).toEqual({ counted: false })
    expect(s.toMove).toBe('player')
    expect(s.locked).toBe(4)
    expect(s.active).toBeNull()
  })

  it('no-op release from an off-grid start, despite float noise', () => {
    const s = fresh()
    s.locked = 4
    s.rotation[3] = 0.7 // 0.7 + 30 - 30 !== 0.7 in floating point
    startTurn(s, 3)
    applyRotation(s, 30)
    applyRotation(s, -30)
    expect(s.active?.transfers).toBe(0)
    expect(endTurn(s)).toEqual({ counted: false })
    expect(s.toMove).toBe('player')
  })

  it('startTurn on locked dial throws', () => {
    const s = fresh()
    s.locked = 3
    expect(() => startTurn(s, 3)).toThrow()
  })

  it('canTurn is false while a turn is active', () => {
    const s = fresh()
    startTurn(s, 3)
    expect(canTurn(s, 'player', 2)).toBe(false)
  })

  it('applyRotation when status is over returns [] and leaves rotation unchanged', () => {
    const s = fresh()
    startTurn(s, 1)
    s.status = { kind: 'over', winner: null, reason: { type: 'noProgress' } }
    expect(applyRotation(s, 50)).toEqual([])
    expect(s.rotation[1]).toBe(0)
  })

  it('applyRotation and endTurn throw without an active turn', () => {
    const s = fresh()
    expect(() => applyRotation(s, 5)).toThrow()
    expect(() => endTurn(s)).toThrow()
  })

  it('zero delta returns []', () => {
    const s = fresh()
    startTurn(s, 1)
    expect(applyRotation(s, 0)).toEqual([])
  })

  it('fast equals slow with fractional and negative increments', () => {
    const plan: [number, number[]][] = [
      [1, [0.25, 0.3, 0.7, -0.7, 3.1]],
      [2, [0.3, 0.3, 0.7, 3.1, -0.7]],
    ]
    for (const level of ['beginner', 'normal'] as const) {
      for (const side of ['player', 'computer'] as const) {
        for (let seed = 1; seed <= 15; seed++) {
          for (const [dial, incs] of plan) {
            const mk = () => {
              const s = createGame({ level, seed })
              s.toMove = side
              startTurn(s, dial as 1 | 2)
              return s
            }
            const slow = mk()
            const fast = mk()
            const slowEv: GameEvent[] = []
            let total = 0
            for (let r = 0; r < 120; r++) {
              for (const d of incs) {
                slowEv.push(...applyRotation(slow, d))
                total += d
              }
            }
            const fastEv = applyRotation(fast, total)
            expect(strip(slowEv)).toEqual(strip(fastEv))
            expect(noStep(slow)).toEqual(noStep(fast))
          }
        }
      }
    }
  })

  it('endTurn when over clears active and changes nothing else', () => {
    const s = fresh()
    startTurn(s, 1)
    applyRotation(s, 20)
    s.status = { kind: 'over', winner: null, reason: { type: 'noProgress' } }
    const before = { ...structuredClone(s), active: null }
    expect(endTurn(s)).toEqual({ counted: false })
    expect(s).toEqual(before)
  })

  it('noProgressTurns increments on a counted turn without tray arrivals', () => {
    const s = fresh()
    startTurn(s, 3)
    applyRotation(s, 40)
    endTurn(s)
    expect(s.noProgressTurns).toBe(1)
  })

  it('noProgressTurns resets on a tray arrival', () => {
    const s = createEmptyState()
    s.noProgressTurns = 7
    s.discs.pA1 = { id: 'pA1', owner: 'player', colour: 'A', n: 1 }
    s.discs.pA2 = { id: 'pA2', owner: 'player', colour: 'A', n: 2 }
    s.faces.player[5][0] = 'pA1'
    startTurn(s, 5)
    applyRotation(s, 222)
    expect(s.trays.player).toEqual(['pA1'])
    expect(endTurn(s)).toEqual({ counted: true })
    expect(s.noProgressTurns).toBe(0)
  })
})
