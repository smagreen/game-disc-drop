// Acrylic disc tokens (spec 6.1, `disc_acrylic` in docs/mockups/glass_v2.py),
// rendered once per (colour, number) and cached per renderer.
import { Container, FillGradient, Graphics, Rectangle, Text } from 'pixi.js'
import type { Renderer, Texture } from 'pixi.js'
import type { Colour, Num } from '../engine'
import { DISC_R, polar } from './layout'

/** hi, mid, lo, glow: the mockup's COL table. */
export interface Palette {
  hi: string
  mid: string
  lo: string
  glow: string
}

export const PALETTE: Record<Colour, Palette> = {
  A: { hi: '#e9fdff', mid: '#7ae7ff', lo: '#1b8fb3', glow: '#4fd1ff' }, // cyan
  B: { hi: '#fff0fb', mid: '#ff8ae6', lo: '#a3238a', glow: '#ff4fd8' }, // magenta
}

/** The halo reaches past the puck; the texture frame is a square of this half-size. */
const HALO_R = DISC_R * 1.25 + 12
const TEXTURE_RESOLUTION = 4

const cache = new WeakMap<Renderer, Map<string, Texture>>()

export function makeDiscTexture(renderer: Renderer, colour: Colour, n: Num): Texture {
  let perRenderer = cache.get(renderer)
  if (!perRenderer) {
    perRenderer = new Map()
    cache.set(renderer, perRenderer)
  }
  const key = `${colour}${n}`
  const hit = perRenderer.get(key)
  if (hit) return hit

  const token = buildDisc(colour, n, DISC_R)
  const texture = renderer.generateTexture({
    target: token,
    frame: new Rectangle(-HALO_R, -HALO_R, HALO_R * 2, HALO_R * 2),
    resolution: TEXTURE_RESOLUTION,
    antialias: true,
  })
  token.destroy({ children: true })
  perRenderer.set(key, texture)
  return texture
}

/** The token centred on (0, 0) with radius r. */
function buildDisc(colour: Colour, n: Num, r: number): Container {
  const { hi, mid, lo, glow } = PALETTE[colour]
  const c = new Container()

  // soft halo (the mockup's blurred circle at r * 1.25, opacity 0.45)
  const haloEdge = (r * 1.25) / HALO_R
  c.addChild(
    new Graphics().circle(0, 0, HALO_R).fill(
      new FillGradient({
        type: 'radial',
        center: { x: 0.5, y: 0.5 },
        innerRadius: 0,
        outerCenter: { x: 0.5, y: 0.5 },
        outerRadius: 0.5,
        colorStops: [
          { offset: 0, color: withAlpha(glow, 0.45) },
          { offset: haloEdge * 0.8, color: withAlpha(glow, 0.4) },
          { offset: haloEdge, color: withAlpha(glow, 0.2) },
          { offset: 1, color: withAlpha(glow, 0) },
        ],
      }),
    ),
  )

  // bevelled rim
  c.addChild(
    new Graphics()
      .circle(0, 0, r)
      .fill(
        new FillGradient({
          type: 'radial',
          center: { x: 0.5, y: 0.5 },
          innerRadius: 0,
          outerCenter: { x: 0.5, y: 0.5 },
          outerRadius: 0.5,
          colorStops: [
            { offset: 0, color: lo },
            { offset: 0.72, color: lo },
            { offset: 0.86, color: mid },
            { offset: 1, color: lo },
          ],
        }),
      )
      .stroke({ width: 0.8, color: hi }),
  )

  // translucent face, lit from the upper left
  c.addChild(
    new Graphics()
      .circle(0, 0, r * 0.74)
      .fill(
        new FillGradient({
          type: 'radial',
          center: { x: 0.4, y: 0.35 },
          innerRadius: 0,
          outerCenter: { x: 0.4, y: 0.35 },
          outerRadius: 0.75,
          colorStops: [
            { offset: 0, color: hi },
            { offset: 0.6, color: mid },
            { offset: 1, color: lo },
          ],
        }),
      )
      .stroke({ width: 0.8, color: lo }),
  )

  // knurled edge dots
  const dots = new Graphics()
  for (let k = 0; k < 16; k++) {
    const p = polar(0, 0, r * 0.87, k * 22.5)
    dots.circle(p.x, p.y, r * 0.045)
  }
  dots.fill({ color: hi, alpha: 0.8 })
  c.addChild(dots)

  // specular arc
  c.addChild(
    new Graphics()
      .moveTo(-r * 0.55, -r * 0.25)
      .arcToSvg(r * 0.6, r * 0.6, 0, 0, 1, r * 0.15, -r * 0.6)
      .stroke({ width: r * 0.11, color: '#ffffff', alpha: 0.75, cap: 'round' }),
  )

  // engraved number
  const label = new Text({
    text: String(n),
    style: {
      fontFamily: 'Avenir Next, Helvetica, Arial, sans-serif',
      fontSize: r * 0.95,
      fontWeight: '800',
      fill: lo,
      stroke: { color: hi, width: r * 0.04 },
    },
    resolution: TEXTURE_RESOLUTION,
  })
  label.anchor.set(0.5)
  label.position.set(0, 0.5)
  c.addChild(label)

  return c
}

/** '#rrggbb' -> 'rgba(r,g,b,a)'. */
export function withAlpha(hex: string, alpha: number): string {
  const v = parseInt(hex.slice(1), 16)
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${alpha})`
}
