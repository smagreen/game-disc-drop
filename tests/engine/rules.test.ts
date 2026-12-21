import { describe, expect, it } from 'vitest'
import { checkDraw, expectedNext, judgeStep } from '../../src/engine/rules'
import type { TransferEvent } from '../../src/engine/resolve'
import { createEmptyState, createGame } from '../../src/engine/state'
import type { GameState } from '../../src/engine/state'
import { applyRotation, endTurn, startTurn } from '../../src/engine/turn'
import type { Colour, Num, Side } from '../../src/engine/types'

const NUMS: Num[] = [1, 2, 3, 4, 5]

function withDiscs(s: GameState, sides: Side[], colours: Colour[]): void {
  for (const side of sides)
    for (const colour of colours)
      for (const n of NUMS) {
        const id = `${side[0]}${colour}${n}`
        s.discs[id] = { id, owner: side, colour, n }
      }
}

/** Mimic resolveTransfers: push onto the tray and return the arrival events. */
function arrive(s: GameState, ...arrivals: [Side, string][]): TransferEvent[] {
  return arrivals.map(([side, disc]) => {
    s.trays[side].push(disc)
    return {
      type: 'transfer',
      step: s.stepCounter,
      side,
      disc,
      from: { kind: 'slot', side, dial: 5, slot: 0 },
      to: { kind: 'tray', side },
    }
  })
}

function setup(colours: Colour[] = ['A']): GameState {
  const s = createEmptyState()
  withDiscs(s, ['player', 'computer'], colours)
  s.toMove = 'player'
  s.active = { dial: 5, startRotation: 0, transfers: 0, trayArrivals: 0 }
  return s
}

describe('rules', () => {
  it('in-order arrivals keep playing', () => {
    const s = setup()
    judgeStep(s, arrive(s, ['player', 'pA1'], ['player', 'pA2']), 'player')
    expect(s.status).toEqual({ kind: 'playing' })
    expect(s.active?.trayArrivals).toBe(2)
  })

  it("out-of-order on the mover's own side -> mover loses", () => {
    const s = setup()
    judgeStep(s, arrive(s, ['player', 'pA1']), 'player')
    judgeStep(s, arrive(s, ['player', 'pA3']), 'player')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'computer',
      reason: { type: 'outOfOrder', side: 'player', disc: 'pA3', expected: 2 },
    })
  })

  it("out-of-order on the opponent's side mid-drag -> opponent loses", () => {
    const s = setup()
    judgeStep(s, arrive(s, ['computer', 'cA2']), 'player')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'player',
      reason: { type: 'outOfOrder', side: 'computer', disc: 'cA2', expected: 1 },
    })
  })

  it("win on the opponent's turn", () => {
    const s = setup()
    s.trays.computer = ['cA1', 'cA2', 'cA3', 'cA4']
    s.trays.player = ['pA1']
    judgeStep(s, arrive(s, ['computer', 'cA5']), 'player')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'computer',
      reason: { type: 'allHome', side: 'computer' },
    })
  })

  it('both violate in one step -> mover loses, with mover first violating disc', () => {
    const s = setup()
    judgeStep(s, arrive(s, ['computer', 'cA2'], ['player', 'pA4'], ['player', 'pA1']), 'player')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'computer',
      reason: { type: 'outOfOrder', side: 'player', disc: 'pA4', expected: 1 },
    })
    const t = setup()
    judgeStep(t, arrive(t, ['computer', 'cA2'], ['player', 'pA4']), 'computer')
    expect(t.status).toMatchObject({
      winner: 'player',
      reason: { type: 'outOfOrder', side: 'computer', disc: 'cA2' },
    })
  })

  it('both complete in the same step -> mover wins', () => {
    const s = setup()
    s.trays.player = ['pA1', 'pA2', 'pA3', 'pA4']
    s.trays.computer = ['cA1', 'cA2', 'cA3', 'cA4']
    judgeStep(s, arrive(s, ['computer', 'cA5'], ['player', 'pA5']), 'computer')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'computer',
      reason: { type: 'allHome', side: 'computer' },
    })
  })

  it('a violation beats a completed tray', () => {
    const s = setup()
    s.trays.player = ['pA1', 'pA2', 'pA3', 'pA4']
    s.trays.computer = ['cA1', 'cA2', 'cA3']
    judgeStep(s, arrive(s, ['player', 'pA5'], ['computer', 'cA5']), 'player')
    expect(s.status).toMatchObject({
      winner: 'player',
      reason: { type: 'outOfOrder', side: 'computer', disc: 'cA5', expected: 4 },
    })
  })

  it('normal level interleaving', () => {
    const s = setup(['A', 'B'])
    judgeStep(s, arrive(s, ['player', 'pA1'], ['player', 'pB1'], ['player', 'pB2'], ['player', 'pA2']), 'player')
    expect(s.status).toEqual({ kind: 'playing' })
    judgeStep(s, arrive(s, ['player', 'pB3']), 'player')
    expect(s.status.kind).toBe('playing')
    const t = setup(['A', 'B'])
    judgeStep(t, arrive(t, ['player', 'pA1'], ['player', 'pB1']), 'player')
    judgeStep(t, arrive(t, ['player', 'pB3']), 'player')
    expect(t.status).toMatchObject({
      winner: 'computer',
      reason: { type: 'outOfOrder', side: 'player', disc: 'pB3', expected: 2 },
    })
  })

  it('throws on an arrival whose disc is not in s.discs', () => {
    const s = setup()
    expect(() => judgeStep(s, arrive(s, ['player', 'zzz']), 'player')).toThrow(/zzz/)
  })

  it('a side with no discs cannot win; the other side can', () => {
    const s = createEmptyState()
    for (const n of NUMS) s.discs[`pA${n}`] = { id: `pA${n}`, owner: 'player', colour: 'A', n }
    s.active = { dial: 5, startRotation: 0, transfers: 0, trayArrivals: 0 }
    s.trays.player = ['pA1', 'pA2', 'pA3', 'pA4']
    judgeStep(s, arrive(s, ['player', 'pA5']), 'computer')
    expect(s.status).toEqual({
      kind: 'over',
      winner: 'player',
      reason: { type: 'allHome', side: 'player' },
    })
  })

  it('does nothing once the game is over', () => {
    const s = setup()
    s.status = { kind: 'over', winner: null, reason: { type: 'noProgress' } }
    const before = structuredClone(s.status)
    judgeStep(s, arrive(s, ['player', 'pA3']), 'player')
    expect(s.status).toEqual(before)
    s.noProgressTurns = 99
    checkDraw(s)
    expect(s.status).toEqual(before)
  })

  it('expectedNext', () => {
    const s = setup(['A', 'B'])
    expect(expectedNext(s, 'player', 'A')).toBe(1)
    s.trays.player = ['pA1', 'pA2', 'pB1']
    expect(expectedNext(s, 'player', 'A')).toBe(3)
    expect(expectedNext(s, 'player', 'B')).toBe(2)
    s.trays.player = ['pA1', 'pA2', 'pA3', 'pA4', 'pA5']
    expect(expectedNext(s, 'player', 'A')).toBeNull()
    expect(expectedNext(s, 'computer', 'A')).toBe(1)
  })

  describe('draw', () => {
    function drawGame(arrivalTurn: number | null): GameState {
      const s = createGame({ level: 'beginner', seed: 1 })
      s.discs = {}
      s.chutes = { player: { left: [], right: [] }, computer: { left: [], right: [] } }
      for (const id of ['pA1', 'pA2'])
        s.discs[id] = { id, owner: 'player', colour: 'A', n: id === 'pA1' ? 1 : 2 }
      s.discs.cA1 = { id: 'cA1', owner: 'computer', colour: 'A', n: 1 }
      s.toMove = 'player'
      for (let t = 1; t <= 30; t++) {
        if (t === arrivalTurn) {
          s.rotation[5] = 240 - 18 - 1
          s.faces.player[5][0] = 'pA1'
        }
        const dial = t === arrivalTurn ? 5 : t % 2 === 1 ? 1 : 2
        startTurn(s, dial)
        applyRotation(s, t === arrivalTurn ? 1 : 10)
        expect(endTurn(s).counted).toBe(true)
        if (s.status.kind === 'over') break
      }
      return s
    }

    it('30 counted turns with no arrivals -> draw', () => {
      const s = drawGame(null)
      expect(s.noProgressTurns).toBe(30)
      expect(s.status).toEqual({ kind: 'over', winner: null, reason: { type: 'noProgress' } })
    })

    it('an arrival on turn 29 resets the counter', () => {
      const s = drawGame(29)
      expect(s.trays.player).toEqual(['pA1'])
      expect(s.noProgressTurns).toBe(1)
      expect(s.status).toEqual({ kind: 'playing' })
    })

    it('29 turns is not yet a draw', () => {
      const s = createEmptyState()
      s.noProgressTurns = 29
      checkDraw(s)
      expect(s.status.kind).toBe('playing')
      s.noProgressTurns = 30
      checkDraw(s)
      expect(s.status.kind).toBe('over')
    })
  })

  it('applyRotation stops at the losing sample and ends with gameOver', () => {
    const s = createGame({ level: 'beginner', seed: 3 })
    s.toMove = 'player'
    s.rotation[5] = 240 - 18 - 1
    s.chutes.player.left = s.chutes.player.left.filter((id) => id !== 'pA3')
    s.faces.player[5][0] = 'pA3'
    startTurn(s, 5)
    const events = applyRotation(s, 50)
    expect(s.rotation[5]).toBe(221.5)
    const last = events[events.length - 1]
    expect(last).toEqual({
      type: 'gameOver',
      step: s.stepCounter,
      status: {
        kind: 'over',
        winner: 'computer',
        reason: { type: 'outOfOrder', side: 'player', disc: 'pA3', expected: 1 },
      },
    })
    expect(events.filter((e) => e.type === 'gameOver')).toHaveLength(1)
    expect(applyRotation(s, 10)).toEqual([])
    expect(s.rotation[5]).toBe(221.5)
  })
})
