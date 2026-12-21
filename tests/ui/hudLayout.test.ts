import { describe, expect, it } from 'vitest'
import { BOARD_H, BOARD_W } from '../../src/render/layout'
import { hudLayout, PANEL_W } from '../../src/ui/hud'

describe('hudLayout', () => {
  it('puts a side column beside the board on a wide screen, both centred', () => {
    const l = hudLayout(1280, 800)
    expect(l.wide).toBe(true)
    const right = l.board.x + l.board.w
    expect(l.panel!.x).toBeGreaterThan(right)
    expect(l.panel!.x + PANEL_W).toBeLessThanOrEqual(1280)
    expect(l.board.x).toBeCloseTo(1280 - (l.panel!.x + PANEL_W), 6)
    expect(l.board.h).toBeLessThanOrEqual(800)
  })

  it('leaves bars above and below the board in portrait', () => {
    const l = hudLayout(390, 844)
    expect(l.wide).toBe(false)
    expect(l.panel).toBeNull()
    expect(l.board.y).toBeGreaterThanOrEqual(64)
    expect(l.board.y + l.board.h).toBeLessThanOrEqual(844 - 104 + 1e-9)
    expect(l.board.w / l.board.h).toBeCloseTo(BOARD_W / BOARD_H, 6)
    expect(l.fit.offsetY).toBe(l.board.y)
  })
})
