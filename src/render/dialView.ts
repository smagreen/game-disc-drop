// One frosted-glass dial (spec 6.1, docs/mockups/glass_v2.py).
// The dial is split into three stacked parts so lighting stays fixed while the dial turns:
//   base  - static: halo, frosted body, cyan rim, frame arrow
//   view.container - turns: ticks, inner ring, slot cut-outs, magenta arrow
//   top   - static: sheen and hub
// Everything is drawn in the dial's local frame (centre at 0, 0; rotation 0), using
// the dial's own slot and arrow clock angles, so a slot drawn at angle a appears at
// a + rotation once `container.angle = rotation`, exactly like the engine's slotAngle.
import { BlurFilter, Container, FillGradient, Graphics } from 'pixi.js'
import type { DialGeo } from '../engine'
import { polar } from './layout'

export interface DialView {
  container: Container
  setRotation(deg: number): void
  setLocked(locked: boolean): void
  /** Board coordinates; true inside the dial's radius. */
  hitTest(bx: number, by: number): boolean
}

export interface DialParts {
  view: DialView
  base: Container
  top: Container
}

const CYAN = '#4fd1ff'
const ICE = '#bdf2ff'
const MAGENTA = '#ff4fd8'
const SLOT_HOLE = '#06090d'

export function createDialView(d: DialGeo, slotWidth: number): DialParts {
  const { cx, cy, r } = d

  // ---- static base -------------------------------------------------------
  const base = new Container({ x: cx, y: cy })

  const halo = new Graphics().circle(0, 0, r + 6).fill({ color: CYAN, alpha: 0.18 })
  halo.filters = [new BlurFilter({ strength: 12, quality: 4 })]
  base.addChild(halo)

  base.addChild(
    new Graphics().circle(0, 0, r).fill(
      new FillGradient({
        type: 'radial',
        center: { x: 0.38, y: 0.3 },
        innerRadius: 0,
        outerCenter: { x: 0.38, y: 0.3 },
        outerRadius: 0.8,
        colorStops: [
          { offset: 0, color: 'rgba(168,233,255,0.38)' },
          { offset: 0.55, color: 'rgba(58,120,148,0.42)' },
          { offset: 1, color: 'rgba(14,42,56,0.75)' },
        ],
      }),
    ),
  )

  const rim = new Container()
  const rimGlow = new Graphics().circle(0, 0, r).stroke({ width: 4, color: CYAN, alpha: 0.9 })
  rimGlow.filters = [new BlurFilter({ strength: 6, quality: 4 })]
  rim.addChild(rimGlow, new Graphics().circle(0, 0, r).stroke({ width: 3, color: CYAN }))
  base.addChild(rim)

  const frameArrow = polar(0, 0, r + 14, d.arrow)
  base.addChild(glowing(triangle(frameArrow.x, frameArrow.y, d.arrow, true, CYAN)))

  // ---- turning part -------------------------------------------------------
  const container = new Container({ x: cx, y: cy })

  const ticks = new Graphics()
  for (let k = 0; k < 36; k++) {
    const a = polar(0, 0, r - 3, k * 10)
    const b = polar(0, 0, r - (k % 3 === 0 ? 11 : 6), k * 10)
    ticks.moveTo(a.x, a.y).lineTo(b.x, b.y)
  }
  ticks.stroke({ width: 1.2, color: ICE, alpha: 0.7 })
  ticks.circle(0, 0, r * 0.7).stroke({ width: 1, color: ICE, alpha: 0.15 })
  container.addChild(ticks)

  const depth = slotWidth * 1.7
  for (const a of d.slots) {
    const slot = new Graphics()
      .roundRect(-slotWidth / 2 - 2, -r - 4, slotWidth + 4, depth + 4, slotWidth / 2 + 2)
      .fill({ color: CYAN, alpha: 0.55 })
      .roundRect(-slotWidth / 2, -r - 4, slotWidth, depth + 2, slotWidth / 2)
      .fill(SLOT_HOLE)
    slot.angle = a
    container.addChild(slot)
  }

  const dialArrow = polar(0, 0, r * 0.5, d.arrow)
  container.addChild(glowing(triangle(dialArrow.x, dialArrow.y, d.arrow, false, MAGENTA)))

  // ---- static top ---------------------------------------------------------
  const top = new Container({ x: cx, y: cy })
  top.addChild(
    new Graphics().circle(0, 0, r - 2).fill(
      new FillGradient({
        type: 'linear',
        start: { x: 0, y: 0 },
        end: { x: 1, y: 1 },
        colorStops: [
          { offset: 0, color: 'rgba(255,255,255,0.35)' },
          { offset: 0.35, color: 'rgba(255,255,255,0.04)' },
          { offset: 1, color: 'rgba(255,255,255,0)' },
        ],
      }),
    ),
  )
  top.addChild(
    new Graphics()
      .circle(0, 0, Math.max(11, r * 0.18))
      .fill(
        new FillGradient({
          type: 'radial',
          center: { x: 0.35, y: 0.3 },
          innerRadius: 0,
          outerCenter: { x: 0.35, y: 0.3 },
          outerRadius: 0.7,
          colorStops: [
            { offset: 0, color: '#f4feff' },
            { offset: 0.5, color: '#7fcfe6' },
            { offset: 1, color: '#1f5a70' },
          ],
        }),
      )
      .stroke({ width: 1.5, color: ICE }),
  )

  const view: DialView = {
    container,
    setRotation(deg) {
      container.angle = deg
    },
    setLocked(locked) {
      rim.alpha = locked ? 0.3 : 1
    },
    hitTest(bx, by) {
      return Math.hypot(bx - cx, by - cy) <= r
    },
  }
  return { view, base, top }
}

/** Small arrow at (x, y), turned to clock angle `deg`; points outward, or inward if `inward`. */
function triangle(x: number, y: number, deg: number, inward: boolean, color: string): Graphics {
  const pts = inward ? [0, 7, 7, -4, -7, -4] : [0, -7, 7, 4, -7, 4]
  const g = new Graphics().poly(pts).fill(color)
  g.position.set(x, y)
  g.angle = deg
  return g
}

/** The shape over a blurred copy of itself (the mockup's `glow` filter). */
function glowing(shape: Graphics): Container {
  const halo = shape.clone()
  halo.position.copyFrom(shape.position)
  halo.angle = shape.angle
  halo.filters = [new BlurFilter({ strength: 6, quality: 4 })]
  const c = new Container()
  c.addChild(halo, shape)
  return c
}
