// Glow and particle effects (spec 6.1 "bloom and glow, drop light trails and particle
// sparkles on landing"). Costly blur passes are baked once with cacheAsTexture; per
// frame only alphas and a few pooled sprites change.
import { BlurFilter, Container, FillGradient, Graphics, Rectangle, Sprite } from 'pixi.js'
import type { Renderer, Texture } from 'pixi.js'
import { createRng } from '../engine'
import type { Colour, Geometry } from '../engine'
import type { DropEffects } from './animator'
import { channelSegments, chuteCurve, DISC_R, trayChannel, trayRect } from './layout'
import { PALETTE } from './textures'

const CYAN = '#4fd1ff'

/** Bake a static container (and its blur filters) into one texture. */
export function cacheStatic(c: Container, resolution: number): Container {
  c.cacheAsTexture({ resolution, antialias: true })
  return c
}

/** Bloom strength in (0, 1]: a slow breathing pulse, or full and still with reduced motion. */
export function glowLevel(tMs: number, reducedMotion: boolean): number {
  if (reducedMotion) return 1
  return 0.86 + 0.14 * Math.sin((2 * Math.PI * tMs) / 2600)
}

// ---- soft dot texture --------------------------------------------------------

const GLOW_TEX_R = 32
const glowCache = new WeakMap<Renderer, Texture>()

/** A white radial falloff, tinted per use (disc bloom, trail dots, sparkles). */
export function makeGlowTexture(renderer: Renderer): Texture {
  const hit = glowCache.get(renderer)
  if (hit) return hit
  const g = new Graphics().circle(0, 0, GLOW_TEX_R).fill(
    new FillGradient({
      type: 'radial',
      center: { x: 0.5, y: 0.5 },
      innerRadius: 0,
      outerCenter: { x: 0.5, y: 0.5 },
      outerRadius: 0.5,
      colorStops: [
        { offset: 0, color: 'rgba(255,255,255,1)' },
        { offset: 0.35, color: 'rgba(255,255,255,0.55)' },
        { offset: 1, color: 'rgba(255,255,255,0)' },
      ],
    }),
  )
  const tex = renderer.generateTexture({
    target: g,
    frame: new Rectangle(-GLOW_TEX_R, -GLOW_TEX_R, GLOW_TEX_R * 2, GLOW_TEX_R * 2),
    resolution: 2,
    antialias: true,
  })
  g.destroy()
  glowCache.set(renderer, tex)
  return tex
}

// ---- bloom over the channels, chutes and tray -------------------------------

/**
 * Additive blurred copies of the board's glowing paths, baked once. The caller pulses
 * its alpha with `glowLevel`. (Dial rims pulse in their own views, so locking can dim them.)
 */
export function createBloomLayer(geo: Geometry, resolution: number): Container {
  const g = new Graphics()
  for (const [a, b] of channelSegments(geo)) g.moveTo(a.x, a.y).lineTo(b.x, b.y)
  const tray = trayChannel(geo)
  g.moveTo(tray[0]!.x, tray[0]!.y)
  for (const p of tray.slice(1)) g.lineTo(p.x, p.y)
  for (const chute of ['left', 'right'] as const) {
    const { start, control, end } = chuteCurve('player', chute, geo)
    g.moveTo(start.x, start.y).quadraticCurveTo(control.x, control.y, end.x, end.y)
  }
  g.stroke({ width: geo.slotWidth + 10, color: CYAN, alpha: 0.09, cap: 'round', join: 'round' })
  const t = trayRect(geo)
  g.roundRect(t.x - 2, t.y - 2, t.w + 4, t.h + 4, 12).stroke({ width: 6, color: CYAN, alpha: 0.3 })
  g.filters = [new BlurFilter({ strength: 16, quality: 4 })]

  const layer = new Container()
  layer.addChild(g)
  layer.blendMode = 'add'
  return cacheStatic(layer, resolution)
}

// ---- trails and sparkles --------------------------------------------------------

interface Particle {
  sprite: Sprite
  age: number
  life: number
  vx: number
  vy: number
  gravity: number
  scale0: number
  scale1: number
  alpha0: number
}

export interface DropFx extends DropEffects {
  container: Container
  tick(dtMs: number): void
}

const TRAIL_LIFE = 220
const TRAIL_SPACING = 5
/** A disc's trail restarts (no gap fill) after this long without a point. */
const TRAIL_GAP_MS = 60
const SPARKS = 12
const SPARK_LIFE = 480

export function createDropFx(renderer: Renderer): DropFx {
  const container = new Container()
  container.blendMode = 'add'
  const tex = makeGlowTexture(renderer)
  const live: Particle[] = []
  const pool: Sprite[] = []
  /** Last trail point per disc, to fill the gap since the previous frame. */
  const lastTrail = new Map<string, { x: number; y: number; at: number }>()
  let now = 0
  // visual jitter only; seeded so nothing calls Math.random
  const rng = createRng(0x5eed)

  const spawn = (
    x: number,
    y: number,
    colour: string,
    p: Omit<Particle, 'sprite' | 'age'>,
  ): void => {
    const sprite = pool.pop() ?? new Sprite(tex)
    sprite.anchor.set(0.5)
    sprite.position.set(x, y)
    sprite.tint = colour
    sprite.visible = true
    if (!sprite.parent) container.addChild(sprite)
    live.push({ sprite, age: 0, ...p })
    apply(live[live.length - 1]!)
  }

  const apply = (q: Particle): void => {
    const k = Math.min(1, q.age / q.life)
    q.sprite.alpha = q.alpha0 * (1 - k)
    q.sprite.scale.set((q.scale0 + (q.scale1 - q.scale0) * k) / GLOW_TEX_R)
  }

  return {
    container,
    trail(disc, x, y, colour) {
      const c = PALETTE[colour].glow
      const last = lastTrail.get(disc)
      const prev = last && now - last.at <= TRAIL_GAP_MS ? last : undefined
      const dist = prev ? Math.hypot(x - prev.x, y - prev.y) : 0
      const n = prev ? Math.max(1, Math.floor(dist / TRAIL_SPACING)) : 1
      for (let i = 1; i <= n; i++) {
        const px = prev && n > 1 ? prev.x + ((x - prev.x) * i) / n : x
        const py = prev && n > 1 ? prev.y + ((y - prev.y) * i) / n : y
        spawn(px, py, c, {
          life: TRAIL_LIFE,
          vx: 0,
          vy: 0,
          gravity: 0,
          scale0: 11,
          scale1: 4,
          alpha0: 0.5,
        })
      }
      lastTrail.set(disc, { x, y, at: now })
    },
    sparkle(x, y, colour: Colour) {
      const { glow, hi } = PALETTE[colour]
      spawn(x, y, glow, { life: 260, vx: 0, vy: 0, gravity: 0, scale0: 14, scale1: 40, alpha0: 0.7 })
      for (let i = 0; i < SPARKS; i++) {
        const a = (i / SPARKS) * Math.PI * 2 + rng.next() * 0.4
        const v = 0.14 + rng.next() * 0.12 // px per ms
        const rim = DISC_R * 0.8
        spawn(x + Math.cos(a) * rim, y + Math.sin(a) * rim, i % 3 === 0 ? hi : glow, {
          life: SPARK_LIFE * (0.7 + rng.next() * 0.3),
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 0.06,
          gravity: 0.0003,
          scale0: 6,
          scale1: 1.5,
          alpha0: 1,
        })
      }
    },
    tick(dt) {
      now += dt
      for (let i = live.length - 1; i >= 0; i--) {
        const q = live[i]!
        q.age += dt
        if (q.age >= q.life) {
          q.sprite.visible = false
          pool.push(q.sprite)
          live.splice(i, 1)
          continue
        }
        q.vy += q.gravity * dt
        q.sprite.x += q.vx * dt
        q.sprite.y += q.vy * dt
        apply(q)
      }
    },
  }
}
