import { describe, expect, it } from 'vitest'
import { createGame } from '../../src/engine/state'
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
})
