import type { ChuteId, DialId, Side } from './types'

export interface DialGeo {
  id: DialId
  cx: number
  cy: number
  r: number
  slots: number[]
  arrow: number
}

export type LinkKey = '1>2' | '2>3' | '2>4' | '3>4' | '3>5' | '4>5'

export interface Link {
  key: LinkKey
  from: DialId
  to: DialId
  exit: number
  entry: number
}

export interface Geometry {
  dials: Record<DialId, DialGeo>
  links: Link[]
  trayExit: number // dial 5 -> tray
  chuteEntry: Record<Side, Record<ChuteId, number>>
  tolerance: number
  step: number
  slotWidth: number
  slotDepthFromRim: number
}

export const BOARD: Readonly<Geometry> = Object.freeze<Geometry>({
  dials: {
    1: { id: 1, cx: 291, cy: 190, r: 62, slots: [210], arrow: 0 },
    2: { id: 2, cx: 221, cy: 315, r: 76, slots: [30, 150, 270], arrow: 315 },
    3: { id: 3, cx: 336, cy: 410, r: 62, slots: [90, 270], arrow: 45 },
    4: { id: 4, cx: 191, cy: 500, r: 90, slots: [0, 90, 180, 270], arrow: 315 },
    5: { id: 5, cx: 381, cy: 590, r: 100, slots: [18, 90, 162, 234, 306], arrow: 45 },
  },
  links: [
    { key: '1>2', from: 1, to: 2, exit: 210, entry: 30 },
    { key: '2>3', from: 2, to: 3, exit: 120, entry: 310 },
    { key: '2>4', from: 2, to: 4, exit: 180, entry: 10 },
    { key: '3>4', from: 3, to: 4, exit: 230, entry: 65 },
    { key: '3>5', from: 3, to: 5, exit: 150, entry: 349.5 },
    { key: '4>5', from: 4, to: 5, exit: 120, entry: 295 },
  ],
  trayExit: 240,
  chuteEntry: {
    player: { left: 315, right: 45 },
    computer: { left: 45, right: 315 },
  },
  tolerance: 6,
  step: 0.5,
  slotWidth: 32,
  slotDepthFromRim: 24,
})
