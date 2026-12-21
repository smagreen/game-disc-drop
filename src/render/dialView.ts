// One frosted-glass dial (spec 6.1, docs/mockups/glass_v2.py).
// The dial is split into three stacked parts so lighting stays fixed while the dial turns:
//   base  - static: halo, frosted body, cyan rim, frame arrow
//   view.container - turns: ticks, inner ring, slot cut-outs, magenta arrow
//   top   - static: sheen and hub
// Everything is drawn in the dial's local frame (centre at 0, 0; rotation 0), using
// the dial's own slot and arrow clock angles, so a slot drawn at angle a appears at
// a + rotation once `container.angle = rotation`, exactly like the engine's slotAngle.
// Each part's blurred pieces are baked with cacheAsTexture, so a turning dial costs
// one textured quad per part per frame; only alphas and transforms change.
import { BlurFilter, Container, FillGradient, Graphics, Text } from 'pixi.js'
import type { DialGeo } from '../engine'
import { cacheStatic } from './effects'
import { polar } from './layout'

export interface DialView {
  container: Container
  setRotation(deg: number): void
  /** Dims the rim and shows a lock glyph on the hub. */
  setLocked(locked: boolean): void
  /** The "can't turn" cue for a rejected grab: a brief shake (none with reduced motion). */
  shake(): void
  /** Rim bloom strength in (0, 1] (the glow pulse). */
  setGlow(level: number): void
  /** Advance the shake. */
  tick(dtMs: number): void
  /** Board coordinates; true inside the dial's radius. */
  hitTest(bx: number, by: number): boolean
}

export interface DialParts {
  view: DialView
  base: Container
  top: Container
}

export interface DialViewOptions {
  reducedMotion: boolean
  /** Resolution for the baked layers (renderer resolution x largest board scale). */
  cacheResolution: number
}

const CYAN = '#4fd1ff'
const ICE = '#bdf2ff'
const MAGENTA = '#ff4fd8'
const SLOT_HOLE = '#06090d'
const LOCKED_RIM_ALPHA = 0.3
const SHAKE_MS = 320
const SHAKE_PX = 5
const SHAKE_CYCLES = 4

/** Horizontal shake offset at fraction v of the shake: decaying, 0 at both ends. */
function shakeOffset(v: number): number {
  if (v <= 0 || v >= 1) return 0
  return SHAKE_PX * Math.sin(2 * Math.PI * SHAKE_CYCLES * v) * (1 - v)
}

export function createDialView(
  d: DialGeo,
  slotWidth: number,
  opts: DialViewOptions = { reducedMotion: false, cacheResolution: 1 },
): DialParts {
  const { cx, cy, r } = d
  const res = opts.cacheResolution

  // ---- static base -------------------------------------------------------
  const base = new Container({ x: cx, y: cy })
  const body = new Container()

  const halo = new Graphics().circle(0, 0, r + 6).fill({ color: CYAN, alpha: 0.18 })
  halo.filters = [new BlurFilter({ strength: 12, quality: 4 })]
  body.addChild(halo)

  body.addChild(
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

  base.addChild(cacheStatic(body, res))

  const rim = new Container()
  const rimGlowShape = new Graphics().circle(0, 0, r).stroke({ width: 4, color: CYAN, alpha: 0.9 })
  rimGlowShape.filters = [new BlurFilter({ strength: 6, quality: 4 })]
  const rimGlow = cacheStatic(new Container({ children: [rimGlowShape] }), res)
  rim.addChild(rimGlow, new Graphics().circle(0, 0, r).stroke({ width: 3, color: CYAN }))
  base.addChild(rim)

  const frameArrow = polar(0, 0, r + 14, d.arrow)
  base.addChild(cacheStatic(glowing(triangle(frameArrow.x, frameArrow.y, d.arrow, true, CYAN)), res))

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

  // Slots: straight sides, a mouth that flares open at the rim, a rounded inner end.
  const depth = slotWidth * 1.7
  const hw = slotWidth / 2
  const rimR = r + 1.5 // the rim stroke's outer edge, so the mouth cuts the rim cleanly
  const innerY = -r - 2 + depth - hw // centre of the rounded inner end (depth unchanged)
  for (const a of d.slots) {
    const slot = slotShape(new Graphics(), hw + 2, rimR + 0.5, innerY + 0.5)
      .fill({ color: CYAN, alpha: 0.55 })
    slotShape(slot, hw, rimR, innerY).fill(SLOT_HOLE)
    slot.angle = a
    container.addChild(slot)
  }

  // knurled collar round the hub: it turns with the dial, so the knob visibly turns
  const hubR = Math.max(13, r * 0.19)
  container.addChild(knurl(hubR))

  const dialArrow = polar(0, 0, r * 0.5, d.arrow)
  container.addChild(glowing(triangle(dialArrow.x, dialArrow.y, d.arrow, false, MAGENTA)))
  // baked in the dial's own frame; turning only changes the container's transform
  cacheStatic(container, res)

  // ---- static top ---------------------------------------------------------
  const top = new Container({ x: cx, y: cy })
  const lighting = new Container()
  lighting.addChild(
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
  lighting.addChild(
    new Graphics()
      .circle(0, 0, hubR)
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
  top.addChild(cacheStatic(lighting, res))

  // the dial's number (keys 1-5) on the hub, upright; the padlock takes its place when locked
  const label = new Text({
    text: String(d.id),
    style: {
      fontFamily: 'Avenir Next, Helvetica, Arial, sans-serif',
      fontSize: hubR * 1.25,
      fontWeight: '800',
      fill: '#0d1117',
    },
    resolution: res,
  })
  label.anchor.set(0.5)
  label.position.set(0, 0.5)
  top.addChild(label)

  const lock = padlock(hubR)
  lock.visible = false
  top.addChild(lock)

  const parts = [base, container, top]
  let shakeAt: number | null = null

  const view: DialView = {
    container,
    setRotation(deg) {
      container.angle = deg
    },
    setLocked(locked) {
      rim.alpha = locked ? LOCKED_RIM_ALPHA : 1
      lock.visible = locked
      label.visible = !locked
    },
    shake() {
      if (!opts.reducedMotion) shakeAt = 0
    },
    setGlow(level) {
      rimGlow.alpha = level
    },
    tick(dt) {
      if (shakeAt === null) return
      shakeAt += dt
      const v = shakeAt / SHAKE_MS
      if (v >= 1) shakeAt = null
      const dx = shakeOffset(v)
      for (const p of parts) p.x = cx + dx
    },
    hitTest(bx, by) {
      return Math.hypot(bx - cx, by - cy) <= r
    },
  }
  return { view, base, top }
}

/** A knurled collar just outside a hub of radius `hubR`: a dark ring with fine light ridges. */
function knurl(hubR: number): Graphics {
  const inner = hubR - 1
  const outer = hubR + 4
  const ridges = Math.round((2 * Math.PI * outer) / 3.2)
  const g = new Graphics().circle(0, 0, outer).fill('#123848').stroke({ width: 1, color: ICE, alpha: 0.6 })
  for (let k = 0; k < ridges; k++) {
    const deg = (k * 360) / ridges
    const a = polar(0, 0, inner, deg)
    const b = polar(0, 0, outer - 0.5, deg)
    g.moveTo(a.x, a.y).lineTo(b.x, b.y)
  }
  return g.stroke({ width: 1.3, color: ICE, alpha: 0.75 })
}

/** How far each side of a slot's mouth flares out at the rim, and over what length. */
const MOUTH_FLARE = 5
const MOUTH_FLARE_LEN = 12

/**
 * One slot pointing up (towards -y) in the dial's frame: a mouth that flares open and
 * meets the circle of radius `rimR` (the mouth's edge follows that circle), straight
 * sides of half-width `hw`, and a semicircular inner end centred at `innerY`.
 */
function slotShape(g: Graphics, hw: number, rimR: number, innerY: number): Graphics {
  const mx = hw + MOUTH_FLARE
  const my = -Math.sqrt(rimR * rimR - mx * mx) // the mouth's corners, on the rim circle
  const flareEnd = my + MOUTH_FLARE_LEN
  const bend = my + MOUTH_FLARE_LEN * 0.35
  const right = Math.atan2(my, mx)
  const left = Math.atan2(my, -mx)
  return g
    .moveTo(-mx, my)
    .quadraticCurveTo(-hw, bend, -hw, flareEnd)
    .lineTo(-hw, innerY)
    .arc(0, innerY, hw, Math.PI, 0, true)
    .lineTo(hw, flareEnd)
    .quadraticCurveTo(hw, bend, mx, my)
    .arc(0, 0, rimR, right, left, true)
    .closePath()
}

/** Small arrow at (x, y), turned to clock angle `deg`; points outward, or inward if `inward`. */
function triangle(x: number, y: number, deg: number, inward: boolean, color: string): Graphics {
  const pts = inward ? [0, 7, 7, -4, -7, -4] : [0, -7, 7, 4, -7, 4]
  const g = new Graphics().poly(pts).fill(color)
  g.position.set(x, y)
  g.angle = deg
  return g
}

/** A small padlock centred on the hub, scaled to fit inside radius `hubR`. */
function padlock(hubR: number): Graphics {
  const k = hubR / 14
  const w = 12 * k
  const h = 9 * k
  const ink = '#0d1117'
  return new Graphics()
    .arc(0, -h / 2 + 0.5 * k, 3.6 * k, Math.PI, 0)
    .stroke({ width: 1.8 * k, color: ink })
    .roundRect(-w / 2, -h / 2 + 0.5 * k, w, h, 2 * k)
    .fill(ink)
    .circle(0, 1.5 * k, 1.3 * k)
    .fill(ICE)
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
