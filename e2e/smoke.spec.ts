import { expect, test } from '@playwright/test'
import { BOARD } from '../src/engine/geometry'
import type { DialId } from '../src/engine/types'

interface Hook {
  controller: {
    phase: string
    state: { rotation: Record<number, number>; locked: number | null }
  }
  getFit: () => { scale: number; offsetX: number; offsetY: number }
}
declare global {
  interface Window {
    __discDrop: Hook
  }
}

const SWEEP_DEG = 105
const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]

for (const vp of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test(`play a turn on ${vp.name} (${vp.width}x${vp.height})`, async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('favicon')) errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.setViewportSize({ width: vp.width, height: vp.height })

    await page.goto('/')
    await expect(page.locator('h1.logo')).toBeVisible()
    await page.locator('button.level[data-level="beginner"]').click()
    await expect(page.locator('canvas')).toBeVisible()
    await expect(page.locator('.hud-turn')).toBeVisible({ timeout: 3000 })

    // The computer may go first.
    await page.waitForFunction(() => window.__discDrop.controller.phase === 'playerTurn', null, {
      timeout: 15_000,
    })
    // The computer's first turn may have locked a dial: turn one that is free.
    const locked = await page.evaluate(() => window.__discDrop.controller.state.locked)
    const dialId = DIALS.find((d) => d !== locked)!
    const DIAL = BOARD.dials[dialId]
    const rotationOf = (id: DialId) =>
      page.evaluate((d) => window.__discDrop.controller.state.rotation[d], id)
    const before = await rotationOf(dialId)

    const box = await page.locator('canvas').boundingBox()
    if (!box) throw new Error('no canvas')
    const fit = await page.evaluate(() => window.__discDrop.getFit())
    const at = (deg: number, r: number): [number, number] => {
      const a = (deg * Math.PI) / 180
      const bx = DIAL.cx + r * Math.sin(a)
      const by = DIAL.cy - r * Math.cos(a)
      return [box.x + fit.offsetX + bx * fit.scale, box.y + fit.offsetY + by * fit.scale]
    }

    const rim = DIAL.r * 0.85
    await page.mouse.move(...at(0, rim))
    await page.mouse.down()
    const steps = 21
    for (let i = 1; i <= steps; i++) await page.mouse.move(...at((SWEEP_DEG * i) / steps, rim))
    await page.mouse.up()

    await page.waitForFunction(() => window.__discDrop.controller.phase !== 'playerTurn', null, {
      timeout: 5000,
    })
    const after = await rotationOf(dialId)
    expect(after).not.toBe(before)
    expect(errors).toEqual([])
  })
}
