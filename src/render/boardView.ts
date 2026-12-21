// The static board in the "glass and glow" style (spec 6.1, docs/mockups/glass_v2.py):
// slate board with ribs, chutes, recessed glowing channels, tray, and the five dials.
// Layers, bottom up: static board (baked), pulsing bloom (baked, additive), dials,
// discs, drop trails and sparkles.
import { BlurFilter, Container, FillGradient, Graphics } from 'pixi.js'
import type { Application } from 'pixi.js'
import type { ChuteId, DialId, Geometry } from '../engine'
import { createDialView } from './dialView'
import type { DialView } from './dialView'
import { createDiscLayer } from './discLayer'
import type { DiscLayer } from './discLayer'
import { cacheStatic, createBloomLayer, createDropFx, glowLevel } from './effects'
import type { DropFx } from './effects'
import {
  BOARD_H,
  BOARD_W,
  channelSegments,
  chuteCurve,
  MAX_FIT_SCALE,
  trayChannel,
  trayRect,
} from './layout'
import type { Fit } from './layout'

export interface BoardView {
  root: Container
  dials: Record<DialId, DialView>
  discs: DiscLayer
  /** Trails and sparkles, for the animator's `effects`. */
  fx: DropFx
  setFit(f: Fit): void
  /** Per-frame: glow pulse, dial shakes, particles. */
  tick(dtMs: number): void
}

export interface BoardViewOptions {
  reducedMotion: boolean
}

const CYAN = '#4fd1ff'
const DIAL_IDS: readonly DialId[] = [1, 2, 3, 4, 5]
const CHUTES: readonly ChuteId[] = ['left', 'right']

export function createBoardView(
  app: Application,
  geo: Geometry,
  opts: BoardViewOptions = { reducedMotion: false },
): BoardView {
  const root = new Container()
  const board = new Container()
  const W = geo.slotWidth
  const cacheResolution = app.renderer.resolution * MAX_FIT_SCALE

  // background and board
  board.addChild(new Graphics().rect(0, 0, BOARD_W, BOARD_H).fill('#0d1117'))
  board.addChild(
    new Graphics()
      .roundRect(56, 20, BOARD_W - 112, 740, 18)
      .fill(
        new FillGradient({
          type: 'linear',
          start: { x: 0, y: 0 },
          end: { x: 0, y: 1 },
          colorStops: [
            { offset: 0, color: '#1d2632' },
            { offset: 1, color: '#0f141b' },
          ],
        }),
      )
      .stroke({ width: 3, color: '#2a3340' }),
  )
  const ribs = new Graphics()
  for (const y of [250, 360, 470, 580, 690]) ribs.moveTo(34, y).lineTo(BOARD_W - 34, y)
  board.addChild(ribs.stroke({ width: 2, color: '#ffffff', alpha: 0.035 }))

  // chutes into dial 1 (player face only)
  for (const chute of CHUTES) {
    const { start, control, end } = chuteCurve('player', chute, geo)
    const path = (g: Graphics): Graphics =>
      g.moveTo(start.x, start.y).quadraticCurveTo(control.x, control.y, end.x, end.y)
    const glow = path(new Graphics()).stroke({ width: W + 8, color: CYAN, alpha: 0.25, cap: 'round' })
    glow.filters = [new BlurFilter({ strength: 6, quality: 4 })]
    glow.blendMode = 'screen'
    board.addChild(path(new Graphics()).stroke({ width: W + 8, color: '#0a0e13', cap: 'round' }))
    board.addChild(glow)
    board.addChild(path(new Graphics()).stroke({ width: W + 4, color: '#0a0e13', cap: 'round' }))
  }

  // channels: each link's exit on the source rim to its entry on the target rim.
  // A blurred cyan glow (like the chutes), then a crisp bright edge round a dark groove,
  // so they stand out against the slate board.
  const segments = channelSegments(geo)
  const tray = trayChannel(geo)
  const strokeChannels = (g: Graphics, width: number, color: string, alpha: number): Graphics => {
    for (const [a, b] of segments) g.moveTo(a.x, a.y).lineTo(b.x, b.y)
    g.stroke({ width, color, alpha, cap: 'round' })
    g.moveTo(tray[0]!.x, tray[0]!.y)
    for (const p of tray.slice(1)) g.lineTo(p.x, p.y)
    return g.stroke({ width, color, alpha, cap: 'round', join: 'round' })
  }
  const channelGlow = strokeChannels(new Graphics(), W + 12, CYAN, 0.4)
  channelGlow.filters = [new BlurFilter({ strength: 6, quality: 4 })]
  channelGlow.blendMode = 'screen'
  board.addChild(channelGlow)
  const channels = strokeChannels(new Graphics(), W + 6, CYAN, 0.85)
  strokeChannels(channels, W + 2, '#05080c', 1)
  board.addChild(channels)

  // base and tray
  board.addChild(
    new Graphics()
      .roundRect(16, 752, BOARD_W - 32, 70, 10)
      .fill('#141b24')
      .stroke({ width: 2, color: '#2a3340' }),
  )
  const t = trayRect(geo)
  const trayGlow = new Graphics()
    .roundRect(t.x, t.y, t.w, t.h, 10)
    .stroke({ width: 3, color: CYAN, alpha: 0.6 })
  trayGlow.filters = [new BlurFilter({ strength: 6, quality: 4 })]
  board.addChild(trayGlow)
  board.addChild(
    new Graphics()
      .roundRect(t.x, t.y, t.w, t.h, 10)
      .fill('#06090d')
      .stroke({ width: 2, color: CYAN, alpha: 0.6 }),
  )
  root.addChild(cacheStatic(board, cacheResolution))

  // pulsing bloom over chutes, channels and tray
  const bloom = createBloomLayer(geo, cacheResolution)
  root.addChild(bloom)

  // dials
  const dials = {} as Record<DialId, DialView>
  for (const id of DIAL_IDS) {
    const parts = createDialView(geo.dials[id], W, {
      reducedMotion: opts.reducedMotion,
      cacheResolution,
    })
    root.addChild(parts.base, parts.view.container, parts.top)
    dials[id] = parts.view
  }

  // trails and sparkles, then the discs above everything
  const fx = createDropFx(app.renderer)
  root.addChild(fx.container)
  const discs = createDiscLayer(app.renderer, geo)
  root.addChild(discs.container)

  let clock = 0
  const applyGlow = (): void => {
    const level = glowLevel(clock, opts.reducedMotion)
    bloom.alpha = level
    discs.setGlow(level)
    for (const id of DIAL_IDS) dials[id].setGlow(level)
  }
  applyGlow()

  return {
    root,
    dials,
    discs,
    fx,
    setFit(f) {
      root.scale.set(f.scale)
      root.position.set(f.offsetX, f.offsetY)
    },
    tick(dt) {
      clock += dt
      if (!opts.reducedMotion) applyGlow()
      for (const id of DIAL_IDS) dials[id].tick(dt)
      fx.tick(dt)
    },
  }
}
