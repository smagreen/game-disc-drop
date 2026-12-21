// Pure layout maths for the board renderer: no Pixi, no DOM.
// Board units are the 576 x 830 viewBox, y down; angles are clock angles.
import { BOARD, slotAngle } from '../engine'
import type { ChuteId, DialId, GameState, Geometry, Side } from '../engine'

export const BOARD_W = 576
export const BOARD_H = 830
export const DISC_R = 14

export interface Point {
  x: number
  y: number
}

export interface Fit {
  scale: number
  offsetX: number
  offsetY: number
}

/** The largest board scale `fitBoard` uses by default (cached layers render at this). */
export const MAX_FIT_SCALE = 1.25

/** Fit the board into a view, keeping its aspect, centred, scale capped at maxScale. */
export function fitBoard(viewW: number, viewH: number, maxScale = MAX_FIT_SCALE): Fit {
  const scale = Math.min(viewW / BOARD_W, viewH / BOARD_H, maxScale)
  return {
    scale,
    offsetX: (viewW - BOARD_W * scale) / 2,
    offsetY: (viewH - BOARD_H * scale) / 2,
  }
}

export function screenToBoard(fit: Fit, x: number, y: number): Point {
  return { x: (x - fit.offsetX) / fit.scale, y: (y - fit.offsetY) / fit.scale }
}

export function boardToScreen(fit: Fit, x: number, y: number): Point {
  return { x: fit.offsetX + x * fit.scale, y: fit.offsetY + y * fit.scale }
}

/** Point at clock angle `deg`, distance `r` from (cx, cy). */
export function polar(cx: number, cy: number, r: number, deg: number): Point {
  const a = (deg * Math.PI) / 180
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) }
}

/** Centre of a disc sitting in a slot, at r - slotDepthFromRim. */
export function slotPoint(
  s: GameState,
  side: Side,
  dial: DialId,
  slot: number,
  geo: Geometry = BOARD,
): Point {
  const d = geo.dials[dial]
  return polar(d.cx, d.cy, d.r - geo.slotDepthFromRim, slotAngle(s, side, dial, slot, geo))
}

/** Quadratic chute curve from the top of the board to dial 1's rim at the chute's entry angle. */
export interface ChuteCurve {
  start: Point
  control: Point
  end: Point
}

export function chuteCurve(side: Side, chute: ChuteId, geo: Geometry = BOARD): ChuteCurve {
  const d1 = geo.dials[1]
  const entry = geo.chuteEntry[side][chute]
  const dir = Math.sin((entry * Math.PI) / 180) < 0 ? -1 : 1
  const sx = d1.cx + dir * 200
  return {
    start: { x: sx, y: 40 },
    control: { x: sx - dir * 10, y: 120 },
    end: polar(d1.cx, d1.cy, d1.r, entry),
  }
}

/** Disc `index` in a chute (0 = next to drop, nearest dial 1). */
export function chutePoint(side: Side, chute: ChuteId, index: number, geo: Geometry = BOARD): Point {
  const { start, control, end } = chuteCurve(side, chute, geo)
  const t = 0.92 - index * 0.2
  const u = 1 - t
  return {
    x: u * u * start.x + 2 * u * t * control.x + t * t * end.x,
    y: u * u * start.y + 2 * u * t * control.y + t * t * end.y,
  }
}

/** Each link's channel: from its exit on the source rim to its entry on the target rim (r - 6). */
export function channelSegments(geo: Geometry = BOARD): [Point, Point][] {
  return geo.links.map((l) => {
    const a = geo.dials[l.from]
    const b = geo.dials[l.to]
    return [polar(a.cx, a.cy, a.r - 6, l.exit), polar(b.cx, b.cy, b.r - 6, l.entry)]
  })
}

/** Dial 5 -> tray channel: rim exit, a short dog-leg, then straight down into the tray. */
export function trayChannel(geo: Geometry = BOARD): Point[] {
  const d5 = geo.dials[5]
  const a = polar(d5.cx, d5.cy, d5.r - 6, geo.trayExit)
  return [a, { x: a.x - 30, y: a.y + 40 }, { x: a.x - 30, y: 720 }]
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function trayRect(geo: Geometry = BOARD): Rect {
  const [a] = trayChannel(geo)
  return { x: a!.x - 110, y: 732, w: 200, h: 72 }
}

/** Disc `index` of `total` in the player's tray: one row up to 5, two rows beyond. */
export function trayPoint(index: number, total: number, geo: Geometry = BOARD): Point {
  const r = trayRect(geo)
  const rows = total > 5 ? 2 : 1
  const perRow = Math.ceil(total / rows)
  const row = Math.floor(index / perRow)
  const col = index % perRow
  const gap = 32
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  return {
    x: cx + (col - (perRow - 1) / 2) * gap,
    y: rows === 1 ? cy : cy + (row === 0 ? -17 : 17),
  }
}
