import { describe, expect, it } from 'vitest'
import { applyRotation, createGame, startTurn } from '../../src/engine'
import type { GameEvent, GameState, TransferEvent } from '../../src/engine'
import { createAnimator, planDrop } from '../../src/render/animator'
import type { DiscLayer } from '../../src/render/discLayer'
import { chutePoint, slotPoint, trayPoint } from '../../src/render/layout'
import type { Point } from '../../src/render/layout'

// ---- a DiscLayer that records positions, with no Pixi ------------------------

interface FakeLayer extends DiscLayer {
  pos: Map<string, Point>
  animating: Set<string>
  /** Every point ever given to setAnimating, per disc. */
  path: Map<string, Point[]>
}

function engineLocation(s: GameState, id: string): Point | undefined {
  for (const chute of ['left', 'right'] as const) {
    const i = s.chutes.player[chute].indexOf(id)
    if (i >= 0) return chutePoint('player', chute, i)
  }
  for (const d of [1, 2, 3, 4, 5] as const) {
    const slot = s.faces.player[d].indexOf(id)
    if (slot >= 0) return slotPoint(s, 'player', d, slot)
  }
  const t = s.trays.player.indexOf(id)
  const total = Object.values(s.discs).filter((d) => d.owner === 'player').length
  if (t >= 0) return trayPoint(t, total)
  return undefined
}

function fakeLayer(): FakeLayer {
  const pos = new Map<string, Point>()
  const animating = new Set<string>()
  const path = new Map<string, Point[]>()
  return {
    container: null as never,
    pos,
    animating,
    path,
    place(id, x, y) {
      pos.set(id, { x, y })
    },
    setAnimating(id, x, y) {
      animating.add(id)
      pos.set(id, { x, y })
      path.set(id, [...(path.get(id) ?? []), { x, y }])
    },
    release(id) {
      animating.delete(id)
    },
    sync(s) {
      for (const d of Object.values(s.discs)) {
        if (d.owner !== 'player' || animating.has(d.id)) continue
        const p = engineLocation(s, d.id)
        if (p) pos.set(d.id, p)
        else pos.delete(d.id)
      }
    },
  }
}

/** A beginner game with the player to move. */
function playerGame(): GameState {
  const s = createGame({ level: 'beginner', seed: 1 })
  s.toMove = 'player'
  s.locked = null
  return s
}

function turn(s: GameState, dial: 1 | 2 | 3 | 4 | 5, deg: number): GameEvent[] {
  startTurn(s, dial)
  return applyRotation(s, deg)
}

function runUntilIdle(a: { tick(dt: number): void; busy: boolean }, dt = 16): number {
  let t = 0
  while (a.busy && t < 20000) {
    a.tick(dt)
    t += dt
  }
  return t
}

const close = (a: Point | undefined, b: Point | undefined): void => {
  expect(a).toBeDefined()
  expect(b).toBeDefined()
  expect(a!.x).toBeCloseTo(b!.x, 6)
  expect(a!.y).toBeCloseTo(b!.y, 6)
}

// ---- planDrop -------------------------------------------------------------------

describe('planDrop', () => {
  const from = { x: 10, y: 20 }
  const to = { x: 110, y: 220 }

  it('starts at from and ends at to()', () => {
    const f = planDrop(from, () => to, 1)
    close(f(0), from)
    close(f(1), to)
    const g = planDrop(from, () => to, 180)
    close(g(0), from)
    close(g(180), to)
    close(g(500), to) // clamped after the end
  })

  it('moves monotonically along the segment, accelerating', () => {
    const f = planDrop(from, () => to, 180)
    let last = -1
    let lastStep = -1
    for (let t = 0; t <= 180; t += 10) {
      const p = f(t)
      // on the segment from -> to
      const u = (p.x - from.x) / (to.x - from.x)
      expect((p.y - from.y) / (to.y - from.y)).toBeCloseTo(u, 9)
      expect(u).toBeGreaterThanOrEqual(0)
      expect(u).toBeLessThanOrEqual(1)
      expect(u).toBeGreaterThan(last)
      if (last >= 0) {
        const step = u - last
        expect(step).toBeGreaterThan(lastStep) // eased in
        lastStep = step
      }
      last = u
    }
  })

  it('follows a moving target', () => {
    const target = { x: 100, y: 100 }
    const f = planDrop({ x: 0, y: 0 }, () => target, 100)
    const mid1 = f(50)
    target.x = 200
    const mid2 = f(50)
    expect(mid2.x).toBeGreaterThan(mid1.x)
    close(f(100), target)
    target.y = -40
    close(f(100), { x: 200, y: -40 })
  })
})

// ---- the animator ---------------------------------------------------------------

describe('createAnimator', () => {
  it('draws nothing for computer-face transfers but reports computer tray arrivals', () => {
    const s = playerGame()
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    const arrivals: string[] = []
    const transfers: TransferEvent[] = []
    a.onComputerTrayArrival((d) => arrivals.push(d))
    a.onTransfer((e) => transfers.push(e))

    const ev = (disc: string, to: TransferEvent['to'], from: TransferEvent['from']): TransferEvent => ({
      type: 'transfer',
      step: 1,
      side: 'computer',
      disc,
      from,
      to,
    })
    a.push([
      ev('cA1', { kind: 'slot', side: 'computer', dial: 1, slot: 0 }, { kind: 'chute', side: 'computer', chute: 'left' }),
      ev('cA2', { kind: 'tray', side: 'computer' }, { kind: 'slot', side: 'computer', dial: 5, slot: 2 }),
      ev('cA3', { kind: 'slot', side: 'computer', dial: 5, slot: 0 }, { kind: 'slot', side: 'computer', dial: 4, slot: 1 }),
      ev('cA4', { kind: 'tray', side: 'computer' }, { kind: 'slot', side: 'computer', dial: 5, slot: 4 }),
    ])
    runUntilIdle(a)

    expect(arrivals).toEqual(['cA2', 'cA4'])
    expect(transfers).toEqual([])
    expect(layer.path.size).toBe(0)
    expect([...layer.pos.keys()].every((id) => id.startsWith('p'))).toBe(true)
    expect(a.busy).toBe(false)
  })

  it('holds a dropped disc at its old place until its animation plays', () => {
    const s = playerGame()
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    a.tick(16)
    const before = layer.pos.get('pA1')
    close(before, chutePoint('player', 'left', 0))

    const events = turn(s, 1, 105)
    expect(events.some((e) => e.type === 'transfer' && e.disc === 'pA1')).toBe(true)
    a.push(events)
    // pushing alone must not jump the disc to its new engine location
    close(layer.pos.get('pA1'), before)
    // and the next chute disc stays where it was until pA1 actually leaves
    close(layer.pos.get('pA2'), chutePoint('player', 'left', 1))
    expect(a.busy).toBe(true)

    a.tick(90) // half way
    const mid = layer.pos.get('pA1')!
    const end = slotPoint(s, 'player', 1, 0)
    expect(mid.y).toBeGreaterThan(before!.y)
    expect(mid.y).toBeLessThan(end.y)
    // the chute slides up behind the leaving disc rather than jumping onto it
    close(layer.pos.get('pA2'), chutePoint('player', 'left', 0.5))
    runUntilIdle(a)
    close(layer.pos.get('pA2'), chutePoint('player', 'left', 0))
  })

  it('ends with every player disc exactly at its engine location', () => {
    const s = playerGame()
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    const seen: string[] = []
    a.onTransfer((e) => seen.push(`${e.disc}:${e.to.kind}`))

    // chute -> dial 1, then dial 1 -> dial 2 in one push (same disc, twice)
    const events = turn(s, 1, 360)
    const transfers = events.filter(
      (e): e is TransferEvent => e.type === 'transfer' && e.side === 'player',
    )
    expect(transfers.map((e) => e.disc)).toEqual(['pA1', 'pA1'])
    a.push(events)
    expect(runUntilIdle(a)).toBeGreaterThan(0)

    expect(a.busy).toBe(false)
    expect(layer.animating.size).toBe(0)
    expect(seen).toEqual(['pA1:slot', 'pA1:slot'])
    for (const d of Object.values(s.discs)) {
      if (d.owner !== 'player') continue
      close(layer.pos.get(d.id), engineLocation(s, d.id))
    }
  })

  it('plays one disc in order and lands it in the tray', () => {
    const s = playerGame()
    // put pA1 in dial 5 slot 3 (234 deg), 6 deg short of the tray exit
    s.chutes.player.left.shift()
    s.faces.player[5][3] = 'pA1'
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    const landed: Point[] = []
    const a2 = createAnimator(() => s, fakeLayer(), {
      reducedMotion: false,
      effects: { trail() {}, sparkle: (x, y) => landed.push({ x, y }) },
    })
    const events = turn(s, 5, 10)
    expect(events[0]).toMatchObject({ disc: 'pA1', to: { kind: 'tray' } })
    a.push(events)
    a2.push(events)
    runUntilIdle(a)
    runUntilIdle(a2)
    const total = 5
    close(layer.pos.get('pA1'), trayPoint(0, total))
    expect(landed).toHaveLength(1)
    // a fall only goes down; the bounce lifts the disc back up at least once
    const ys = layer.path.get('pA1')!.map((p) => p.y)
    expect(ys.some((y, i) => i > 0 && y < ys[i - 1]! - 1)).toBe(true)
    expect(Math.max(...ys)).toBeLessThanOrEqual(trayPoint(0, total).y + 1e-9)
  })

  it('reports a landing when the drop finishes, not when it starts', () => {
    const s = playerGame()
    s.chutes.player.left.shift()
    s.faces.player[5][3] = 'pA1'
    const a = createAnimator(() => s, fakeLayer(), { reducedMotion: false })
    const log: string[] = []
    let now = 0
    a.onTransfer((e) => log.push(`start ${e.disc} ${now}`))
    a.onLand((e) => log.push(`land ${e.disc} ${e.to.kind} ${now}`))
    a.push(turn(s, 5, 10))
    while (a.busy && now < 2000) {
      a.tick(5)
      now += 5
    }
    // one drop of DROP_MS (180): it starts in the first tick and lands at 180 ms
    expect(log).toEqual(['start pA1 0', 'land pA1 tray 175'])
  })

  it('forgets queued and running drops on reset', () => {
    const s = playerGame()
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    const landed: string[] = []
    a.onLand((e) => landed.push(e.disc))
    a.push(turn(s, 1, 360))
    a.tick(20)
    expect(a.busy).toBe(true)
    a.reset()
    expect(a.busy).toBe(false)
    a.tick(1000)
    expect(landed).toEqual([])
    for (const d of Object.values(s.discs)) {
      if (d.owner === 'player') close(layer.pos.get(d.id), engineLocation(s, d.id))
    }
  })

  it('starts the next drop when the previous is half done', () => {
    const s = playerGame()
    const layer = fakeLayer()
    const a = createAnimator(() => s, layer, { reducedMotion: false })
    const starts: number[] = []
    let now = 0
    a.onTransfer(() => starts.push(now))
    const mk = (disc: string): TransferEvent => ({
      type: 'transfer',
      step: 1,
      side: 'player',
      disc,
      from: { kind: 'chute', side: 'player', chute: 'left' },
      to: { kind: 'slot', side: 'player', dial: 1, slot: 0 },
    })
    a.push([mk('pA1'), mk('pA2'), mk('pA3')])
    while (a.busy && now < 2000) {
      a.tick(5)
      now += 5
    }
    expect(starts).toEqual([0, 90, 180])
  })

  it('compresses durations once the queue is longer than 6', () => {
    const s = createGame({ level: 'normal', seed: 1 })
    const layer = fakeLayer()
    const mk = (disc: string): TransferEvent => ({
      type: 'transfer',
      step: 1,
      side: 'player',
      disc,
      from: { kind: 'chute', side: 'player', chute: disc[1] === 'A' ? 'left' : 'right' },
      to: { kind: 'slot', side: 'player', dial: 1, slot: 0 },
    })
    const ids = Object.keys(s.discs).filter((id) => id.startsWith('p'))
    expect(ids).toHaveLength(10)
    const time = (events: TransferEvent[]): number => {
      const a = createAnimator(() => s, layer, { reducedMotion: false })
      a.push(events)
      return runUntilIdle(a, 1)
    }
    const six = time(ids.slice(0, 6).map(mk))
    const ten = time(ids.map(mk))
    // uncompressed: 5 half-steps + 1 full = 3.5 * 180 = 630 ms for six
    expect(six).toBeGreaterThanOrEqual(630)
    expect(six).toBeLessThanOrEqual(640)
    // ten uncompressed would take 5.5 * 180 = 990 ms
    expect(ten).toBeLessThan(990)
  })

  it('halves drop time with reduced motion and draws no trails or sparkles', () => {
    const s = playerGame()
    let fx = 0
    const a = createAnimator(() => s, fakeLayer(), {
      reducedMotion: true,
      effects: { trail: () => fx++, sparkle: () => fx++ },
    })
    a.push(turn(s, 1, 105))
    expect(runUntilIdle(a, 1)).toBeLessThanOrEqual(92)
    expect(fx).toBe(0)
  })
})
