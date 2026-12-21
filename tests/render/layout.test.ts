import { describe, expect, it } from 'vitest'
import { BOARD, createGame, slotAngle } from '../../src/engine'
import type { DialId } from '../../src/engine'
import {
  boardToScreen,
  chutePoint,
  fitBoard,
  screenToBoard,
  slotPoint,
  trayPoint,
} from '../../src/render/layout'

const rad = (d: number): number => (d * Math.PI) / 180

describe('fitBoard', () => {
  it('fits the board exactly at its own size', () => {
    const f = fitBoard(576, 830)
    expect(f.scale).toBe(1)
    expect(f.offsetX).toBe(0)
    expect(f.offsetY).toBe(0)
  })

  it('scales a narrow portrait view by width and centres vertically', () => {
    const f = fitBoard(400, 900)
    expect(f.scale).toBeCloseTo(400 / 576, 10)
    expect(f.offsetX).toBeCloseTo(0, 10)
    expect(f.offsetY).toBeCloseTo((900 - 830 * (400 / 576)) / 2, 10)
  })

  it('scales a landscape view by height and centres horizontally', () => {
    const f = fitBoard(1600, 415)
    expect(f.scale).toBeCloseTo(0.5, 10)
    expect(f.offsetX).toBeCloseTo((1600 - 288) / 2, 10)
    expect(f.offsetY).toBeCloseTo(0, 10)
  })

  it('caps the scale at maxScale (default 1.25)', () => {
    expect(fitBoard(5760, 8300).scale).toBe(1.25)
    expect(fitBoard(5760, 8300, 2).scale).toBe(2)
    const f = fitBoard(2000, 2000)
    expect(f.offsetX).toBeCloseTo((2000 - 576 * 1.25) / 2, 10)
    expect(f.offsetY).toBeCloseTo((2000 - 830 * 1.25) / 2, 10)
  })
})

describe('screen and board coordinates', () => {
  const fits = [
    fitBoard(576, 830),
    fitBoard(400, 900),
    fitBoard(360, 640),
    fitBoard(1920, 1080),
    fitBoard(1024, 300),
    fitBoard(3000, 3000),
  ]
  const points = [
    { x: 0, y: 0 },
    { x: 576, y: 830 },
    { x: 291, y: 190 },
    { x: -40.5, y: 1000.25 },
  ]
  it('round-trips board -> screen -> board', () => {
    for (const f of fits) {
      for (const p of points) {
        const s = boardToScreen(f, p.x, p.y)
        const b = screenToBoard(f, s.x, s.y)
        expect(b.x).toBeCloseTo(p.x, 9)
        expect(b.y).toBeCloseTo(p.y, 9)
      }
    }
  })
  it('maps the board origin to the fit offset', () => {
    const f = fitBoard(400, 900)
    expect(boardToScreen(f, 0, 0)).toEqual({ x: f.offsetX, y: f.offsetY })
  })
})

describe('slotPoint', () => {
  it('puts player dial 1 slot 0 at rotation 0 one slot depth inside the rim', () => {
    const s = createGame({ level: 'beginner', seed: 1 })
    const p = slotPoint(s, 'player', 1, 0)
    expect(p.x).toBeCloseTo(291 + 38 * Math.sin(rad(210)), 9)
    expect(p.y).toBeCloseTo(190 - 38 * Math.cos(rad(210)), 9)
  })

  it('follows the engine slot angle as the dial turns', () => {
    const s = createGame({ level: 'beginner', seed: 1 })
    s.rotation[2] = 37.5
    const d: DialId = 2
    const g = BOARD.dials[d]
    for (let i = 0; i < g.slots.length; i++) {
      const a = slotAngle(s, 'player', d, i)
      const p = slotPoint(s, 'player', d, i)
      const r = g.r - BOARD.slotDepthFromRim
      expect(p.x).toBeCloseTo(g.cx + r * Math.sin(rad(a)), 9)
      expect(p.y).toBeCloseTo(g.cy - r * Math.cos(rad(a)), 9)
    }
  })
})

describe('chutePoint and trayPoint', () => {
  it('stacks chute discs away from dial 1, next-to-drop nearest', () => {
    const d1 = BOARD.dials[1]
    const dist = (i: number): number => {
      const p = chutePoint('player', 'left', i)
      return Math.hypot(p.x - d1.cx, p.y - d1.cy)
    }
    for (let i = 0; i < 4; i++) expect(dist(i + 1)).toBeGreaterThan(dist(i))
    expect(dist(0)).toBeGreaterThan(d1.r)
  })
  it('puts the player left chute on the left and the right chute on the right', () => {
    expect(chutePoint('player', 'left', 0).x).toBeLessThan(BOARD.dials[1].cx)
    expect(chutePoint('player', 'right', 0).x).toBeGreaterThan(BOARD.dials[1].cx)
  })
  it('keeps tray discs apart and inside the board', () => {
    for (const total of [5, 10]) {
      const pts = Array.from({ length: total }, (_, i) => trayPoint(i, total))
      for (let i = 0; i < total; i++) {
        expect(pts[i]!.y).toBeGreaterThan(700)
        expect(pts[i]!.y).toBeLessThan(830)
        for (let j = 0; j < i; j++) {
          const d = Math.hypot(pts[i]!.x - pts[j]!.x, pts[i]!.y - pts[j]!.y)
          expect(d).toBeGreaterThanOrEqual(28)
        }
      }
    }
  })
})
