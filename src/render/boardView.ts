// The static board in the "glass and glow" style (spec 6.1, docs/mockups/glass_v2.py):
// slate board with ribs, chutes, recessed glowing channels, tray, and the five dials.
import { BlurFilter, Container, FillGradient, Graphics } from 'pixi.js'
import type { Application } from 'pixi.js'
import type { ChuteId, DialId, Geometry } from '../engine'
import { createDialView } from './dialView'
import type { DialView } from './dialView'
import { createDiscLayer } from './discLayer'
import type { DiscLayer } from './discLayer'
import { BOARD_H, BOARD_W, chuteCurve, polar, trayChannel, trayRect } from './layout'
import type { Fit } from './layout'

export interface BoardView {
  root: Container
  dials: Record<DialId, DialView>
  discs: DiscLayer
  setFit(f: Fit): void
}

const CYAN = '#4fd1ff'
const DIAL_IDS: readonly DialId[] = [1, 2, 3, 4, 5]
const CHUTES: readonly ChuteId[] = ['left', 'right']

export function createBoardView(app: Application, geo: Geometry): BoardView {
  const root = new Container()
  const W = geo.slotWidth

  // background and board
  root.addChild(new Graphics().rect(0, 0, BOARD_W, BOARD_H).fill('#0d1117'))
  root.addChild(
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
  root.addChild(ribs.stroke({ width: 2, color: '#ffffff', alpha: 0.035 }))

  // chutes into dial 1 (player face only)
  for (const chute of CHUTES) {
    const { start, control, end } = chuteCurve('player', chute, geo)
    const path = (g: Graphics): Graphics =>
      g.moveTo(start.x, start.y).quadraticCurveTo(control.x, control.y, end.x, end.y)
    const glow = path(new Graphics()).stroke({ width: W + 8, color: CYAN, alpha: 0.25, cap: 'round' })
    glow.filters = [new BlurFilter({ strength: 6, quality: 4 })]
    glow.blendMode = 'screen'
    root.addChild(path(new Graphics()).stroke({ width: W + 8, color: '#0a0e13', cap: 'round' }))
    root.addChild(glow)
    root.addChild(path(new Graphics()).stroke({ width: W + 4, color: '#0a0e13', cap: 'round' }))
  }

  // channels: each link's exit on the source rim to its entry on the target rim
  const channels = new Graphics()
  const segments: [number, number, number, number][] = geo.links.map((l) => {
    const a = geo.dials[l.from]
    const b = geo.dials[l.to]
    const s = polar(a.cx, a.cy, a.r - 6, l.exit)
    const e = polar(b.cx, b.cy, b.r - 6, l.entry)
    return [s.x, s.y, e.x, e.y]
  })
  const tray = trayChannel(geo)
  const strokeChannels = (width: number, color: string, alpha: number): void => {
    for (const [x1, y1, x2, y2] of segments) channels.moveTo(x1, y1).lineTo(x2, y2)
    channels.stroke({ width, color, alpha, cap: 'round' })
    channels.moveTo(tray[0]!.x, tray[0]!.y)
    for (const p of tray.slice(1)) channels.lineTo(p.x, p.y)
    channels.stroke({ width, color, alpha, cap: 'round', join: 'round' })
  }
  strokeChannels(W + 6, CYAN, 0.35)
  strokeChannels(W + 2, '#080b10', 1)
  root.addChild(channels)

  // base and tray
  root.addChild(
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
  root.addChild(trayGlow)
  root.addChild(
    new Graphics()
      .roundRect(t.x, t.y, t.w, t.h, 10)
      .fill('#06090d')
      .stroke({ width: 2, color: CYAN, alpha: 0.6 }),
  )

  // dials
  const dials = {} as Record<DialId, DialView>
  for (const id of DIAL_IDS) {
    const parts = createDialView(geo.dials[id], W)
    root.addChild(parts.base, parts.view.container, parts.top)
    dials[id] = parts.view
  }

  // discs above everything
  const discs = createDiscLayer(app.renderer, geo)
  root.addChild(discs.container)

  return {
    root,
    dials,
    discs,
    setFit(f) {
      root.scale.set(f.scale)
      root.position.set(f.offsetX, f.offsetY)
    },
  }
}
