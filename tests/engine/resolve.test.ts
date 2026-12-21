import { describe, expect, it } from 'vitest'
import { resolveTransfers } from '../../src/engine/resolve'
import { BOARD } from '../../src/engine/geometry'
import type { Geometry } from '../../src/engine/geometry'
import { createEmptyState } from '../../src/engine/state'

describe('resolveTransfers', () => {
  it('1>2 at rotation 0', () => {
    const s = createEmptyState()
    s.faces.player[1][0] = 'pA1'
    const ev = resolveTransfers(s)
    expect(ev).toEqual([
      {
        type: 'transfer',
        step: 0,
        side: 'player',
        disc: 'pA1',
        from: { kind: 'slot', side: 'player', dial: 1, slot: 0 },
        to: { kind: 'slot', side: 'player', dial: 2, slot: 0 },
      },
    ])
    expect(s.faces.player[1][0]).toBeNull()
    expect(s.faces.player[2][0]).toBe('pA1')
  })

  it('tolerance edge', () => {
    const a = createEmptyState()
    a.faces.player[1][0] = 'pA1'
    a.rotation[1] = 6
    expect(resolveTransfers(a)).toHaveLength(1)
    const b = createEmptyState()
    b.faces.player[1][0] = 'pA1'
    b.rotation[1] = 6.01
    expect(resolveTransfers(b)).toHaveLength(0)
    expect(b.faces.player[1][0]).toBe('pA1')
  })

  it('blocked target', () => {
    const s = createEmptyState()
    s.faces.player[1][0] = 'pA1'
    s.faces.player[2][0] = 'pA2'
    expect(resolveTransfers(s)).toEqual([])
    expect(s.faces.player[1][0]).toBe('pA1')
  })

  it('computer face uses delta', () => {
    const s = createEmptyState()
    s.delta[1] = 15
    s.faces.computer[1][0] = 'cA1'
    expect(resolveTransfers(s)).toEqual([])
    s.rotation[1] = -15
    s.faces.player[1][0] = 'pA1'
    const ev = resolveTransfers(s)
    expect(ev.map((e) => e.disc)).toEqual(['cA1'])
    expect(s.faces.player[1][0]).toBe('pA1')
  })

  it('chute feed, player', () => {
    const s = createEmptyState()
    s.chutes.player.left = ['pA1', 'pA2']
    s.rotation[1] = 105
    const ev = resolveTransfers(s)
    expect(ev).toEqual([
      {
        type: 'transfer',
        step: 0,
        side: 'player',
        disc: 'pA1',
        from: { kind: 'chute', side: 'player', chute: 'left' },
        to: { kind: 'slot', side: 'player', dial: 1, slot: 0 },
      },
    ])
    expect(s.chutes.player.left).toEqual(['pA2'])
    expect(s.faces.player[1][0]).toBe('pA1')
  })

  it('chute feed, computer', () => {
    const s = createEmptyState()
    s.delta[1] = 10
    s.chutes.computer.left = ['cA1', 'cA2']
    s.rotation[1] = -165 - 10
    const ev = resolveTransfers(s)
    expect(ev).toHaveLength(1)
    expect(s.chutes.computer.left).toEqual(['cA2'])
    expect(s.faces.computer[1][0]).toBe('cA1')
  })

  it('tray', () => {
    const s = createEmptyState()
    s.rotation[5] = 240 - 18
    s.faces.player[5][0] = 'pA3'
    const ev = resolveTransfers(s)
    expect(ev).toEqual([
      {
        type: 'transfer',
        step: 0,
        side: 'player',
        disc: 'pA3',
        from: { kind: 'slot', side: 'player', dial: 5, slot: 0 },
        to: { kind: 'tray', side: 'player' },
      },
    ])
    expect(s.trays.player).toEqual(['pA3'])
    expect(s.faces.player[5][0]).toBeNull()
  })

  it('one move per call', () => {
    const s = createEmptyState()
    s.stepCounter = 7
    // the arriving disc lands exactly on the 2>3 exit, with a free 2>3 target on dial 3
    const geo: Geometry = {
      ...BOARD,
      links: BOARD.links.map((l) => (l.key === '1>2' ? { ...l, entry: 120 } : l)),
    }
    s.rotation[2] = 90 // slot 0 at 120 = 2>3 exit and 1>2 entry
    s.rotation[3] = 40 // slot 1 at 310 = 2>3 entry
    s.faces.player[1][0] = 'pA1'
    const ev = resolveTransfers(s, geo)
    expect(ev).toHaveLength(1)
    expect(ev[0]?.step).toBe(7)
    expect(s.faces.player[2][0]).toBe('pA1')
  })

  it('cascade runs downstream-first in one call', () => {
    const geo: Geometry = {
      ...BOARD,
      links: BOARD.links.map((l) => (l.key === '2>4' ? { ...l, entry: 120 } : l)),
    }
    const s = createEmptyState(geo)
    s.rotation[4] = 30 // slots 30,120,210,300
    s.rotation[5] = -11 // slot 4 at 295
    s.rotation[2] = 30 // slots 60,180,300
    s.faces.player[4][1] = 'pA4'
    s.faces.player[2][1] = 'pA2'
    const ev = resolveTransfers(s, geo)
    expect(ev.map((e) => [e.disc, e.to])).toEqual([
      ['pA4', { kind: 'slot', side: 'player', dial: 5, slot: 4 }],
      ['pA2', { kind: 'slot', side: 'player', dial: 4, slot: 1 }],
    ])
    expect(s.faces.player[4][1]).toBe('pA2')
    expect(s.faces.player[5][4]).toBe('pA4')
  })

  it('pass order: independent 4>5 is emitted before 1>2 in one pass', () => {
    const s = createEmptyState()
    s.rotation[4] = 30 // slot 1 at 120 = 4>5 exit
    s.rotation[5] = -11 // slot 4 at 295 = 4>5 entry
    s.faces.player[4][1] = 'pA4'
    s.faces.player[1][0] = 'pA1' // 1>2 at rotation 0
    const ev = resolveTransfers(s)
    expect(ev.map((e) => e.disc)).toEqual(['pA4', 'pA1'])
  })

  it('side order: toMove first, then the other side', () => {
    const make = (toMove: 'player' | 'computer') => {
      const s = createEmptyState()
      s.toMove = toMove
      s.faces.player[1][0] = 'pA1'
      s.faces.computer[1][0] = 'cA1'
      return resolveTransfers(s).map((e) => e.disc)
    }
    expect(make('computer')).toEqual(['cA1', 'pA1'])
    expect(make('player')).toEqual(['pA1', 'cA1'])
  })
})
