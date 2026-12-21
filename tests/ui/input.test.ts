import { describe, expect, it } from 'vitest'
import { BOARD } from '../../src/engine'
import { pointerAngle, unwrapDelta } from '../../src/ui/input'

describe('unwrapDelta', () => {
  it('stays continuous across 0 degrees', () => {
    expect(unwrapDelta(350, 10)).toBe(20)
    expect(unwrapDelta(10, 350)).toBe(-20)
  })

  it('maps a half turn to +180', () => {
    expect(unwrapDelta(0, 180)).toBe(180)
  })

  it('sums to 720 over two full pointer circles', () => {
    let total = 0
    let prev = 0
    for (let k = 1; k <= 144; k++) {
      const next = (k * 5) % 360
      total += unwrapDelta(prev, next)
      prev = next
    }
    expect(total).toBe(720)
  })
})

describe('pointerAngle', () => {
  const d1 = BOARD.dials[1]

  it('is 0 at the top of dial 1', () => {
    expect(pointerAngle(d1, d1.cx, d1.cy - 40)).toBe(0)
  })

  it('is 90 to the right of dial 1', () => {
    expect(pointerAngle(d1, d1.cx + 40, d1.cy)).toBeCloseTo(90, 9)
  })
})
