import { norm } from './angles'
import { BOARD } from './geometry'
import type { Geometry } from './geometry'
import { createRng } from './rng'
import type { ChuteId, Colour, DialId, Num, Side } from './types'

export type Level = 'beginner' | 'normal' | 'expert'

export interface Disc {
  id: string
  owner: Side
  colour: Colour
  n: Num
}

export type Location =
  | { kind: 'chute'; side: Side; chute: ChuteId }
  | { kind: 'slot'; side: Side; dial: DialId; slot: number }
  | { kind: 'tray'; side: Side }

export type EndReason =
  | { type: 'outOfOrder'; side: Side; disc: string; expected: Num }
  | { type: 'allHome'; side: Side }
  | { type: 'noProgress' }

export type Status =
  | { kind: 'playing' }
  | { kind: 'over'; winner: Side | null; reason: EndReason }

export interface ActiveTurn {
  dial: DialId
  startRotation: number
  transfers: number
  trayArrivals: number
}

export interface GameState {
  level: Level
  discs: Record<string, Disc>
  rotation: Record<DialId, number>
  /** Applies to the computer face only. */
  delta: Record<DialId, number>
  faces: Record<Side, Record<DialId, (string | null)[]>>
  /** Index 0 = next to drop. */
  chutes: Record<Side, Record<ChuteId, string[]>>
  trays: Record<Side, string[]>
  toMove: Side
  locked: DialId | null
  noProgressTurns: number
  active: ActiveTurn | null
  stepCounter: number
  status: Status
}

export interface CreateOptions {
  level: Level
  seed: number
  playerOrder?: Num[]
  computerOrder?: Num[]
}

const DIAL_IDS: readonly DialId[] = [1, 2, 3, 4, 5]
const SIDES: readonly Side[] = ['player', 'computer']
const NUMS: readonly Num[] = [1, 2, 3, 4, 5]

function perDial<T>(f: (d: DialId) => T): Record<DialId, T> {
  return { 1: f(1), 2: f(2), 3: f(3), 4: f(4), 5: f(5) }
}

function perSide<T>(f: (s: Side) => T): Record<Side, T> {
  return { player: f('player'), computer: f('computer') }
}

export function createEmptyState(geo: Geometry = BOARD): GameState {
  return {
    level: 'normal',
    discs: {},
    rotation: perDial(() => 0),
    delta: perDial(() => 0),
    faces: perSide(() =>
      perDial((d) => new Array<string | null>(geo.dials[d].slots.length).fill(null)),
    ),
    chutes: perSide(() => ({ left: [], right: [] })),
    trays: perSide(() => []),
    toMove: 'player',
    locked: null,
    noProgressTurns: 0,
    active: null,
    stepCounter: 0,
    status: { kind: 'playing' },
  }
}

function checkOrder(name: string, order: Num[] | undefined): Num[] {
  if (!order) throw new Error(`expert level requires ${name}`)
  const ok = order.length === 5 && NUMS.every((n) => order.includes(n))
  if (!ok) throw new Error(`${name} must be a permutation of 1-5`)
  return order
}

export function createGame(opts: CreateOptions, geo: Geometry = BOARD): GameState {
  const s = createEmptyState(geo)
  s.level = opts.level

  const orders: Record<Side, Num[]> =
    opts.level === 'expert'
      ? {
          player: checkOrder('playerOrder', opts.playerOrder),
          computer: checkOrder('computerOrder', opts.computerOrder),
        }
      : { player: [...NUMS], computer: [...NUMS] }

  const add = (owner: Side, colour: Colour, n: Num): string => {
    const id = `${owner[0]}${colour}${n}`
    s.discs[id] = { id, owner, colour, n }
    return id
  }
  for (const side of SIDES) {
    s.chutes[side].left = orders[side].map((n) => add(side, 'A', n))
    if (opts.level === 'normal') s.chutes[side].right = NUMS.map((n) => add(side, 'B', n))
  }

  const rng = createRng(opts.seed)
  for (const d of DIAL_IDS) s.delta[d] = rng.next() * 40 - 20
  s.toMove = rng.pick<Side>(SIDES)
  return s
}

export function cloneState(s: GameState): GameState {
  return structuredClone(s)
}

/** Current clock angle of a slot, normalised to [0, 360). */
export function slotAngle(
  s: GameState,
  side: Side,
  dial: DialId,
  slot: number,
  geo: Geometry = BOARD,
): number {
  const base = geo.dials[dial].slots[slot]
  if (base === undefined) throw new Error(`no slot ${slot} on dial ${dial}`)
  return norm(base + s.rotation[dial] + (side === 'computer' ? s.delta[dial] : 0))
}
