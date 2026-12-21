import { describe, expect, it } from 'vitest'
import { angDiff, clockAngle, norm } from '../../src/engine/angles'
import { BOARD } from '../../src/engine/geometry'
import type { DialId } from '../../src/engine/types'

describe('angles', () => {
  it('norm wraps into [0,360)', () => {
    expect(norm(-30)).toBe(330)
    expect(norm(725)).toBe(5)
    expect(norm(360)).toBe(0)
  })
  it('angDiff is the smallest absolute difference', () => {
    expect(angDiff(355, 5)).toBe(10)
    expect(angDiff(10, 190)).toBe(180)
  })
  it('clockAngle uses clock angles with y down', () => {
    expect(clockAngle(0, -1)).toBe(0)
    expect(clockAngle(1, 0)).toBe(90)
    expect(clockAngle(0, 1)).toBe(180)
    expect(clockAngle(-1, 0)).toBe(270)
  })
})

describe('BOARD', () => {
  const ids: DialId[] = [1, 2, 3, 4, 5]
  it('link entries point towards the source dial within 15 degrees', () => {
    for (const l of BOARD.links) {
      const s = BOARD.dials[l.from]
      const t = BOARD.dials[l.to]
      expect(angDiff(l.entry, clockAngle(s.cx - t.cx, s.cy - t.cy))).toBeLessThanOrEqual(15)
    }
  })
  it('flow is exactly the expected link set', () => {
    expect(BOARD.links.map((l) => l.key).sort()).toEqual(['1>2', '2>3', '2>4', '3>4', '3>5', '4>5'])
    for (const l of BOARD.links) expect(l.key).toBe(`${l.from}>${l.to}`)
  })
  it('slot counts are 1/3/2/4/5 and evenly spaced', () => {
    expect(ids.map((i) => BOARD.dials[i].slots.length)).toEqual([1, 3, 2, 4, 5])
    for (const i of ids) {
      const s = BOARD.dials[i].slots
      const gap = 360 / s.length
      for (let k = 0; k < s.length; k++) {
        expect(angDiff(s[k]!, s[(k + 1) % s.length]!)).toBeCloseTo(s.length === 1 ? 0 : gap, 9)
      }
    }
  })
  it('exits on one dial are at least 2 x tolerance apart', () => {
    for (const i of ids) {
      const exits = BOARD.links.filter((l) => l.from === i).map((l) => l.exit)
      if (i === 5) exits.push(BOARD.trayExit)
      for (let a = 0; a < exits.length; a++)
        for (let b = a + 1; b < exits.length; b++)
          expect(angDiff(exits[a]!, exits[b]!)).toBeGreaterThanOrEqual(2 * BOARD.tolerance)
    }
  })
})
