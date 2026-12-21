import { BOARD, createEmptyState } from '../engine'
import type { ChuteId, DialId, Disc, GameState, Level, Side } from '../engine'

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const CHUTES: readonly ChuteId[] = ['left', 'right']

/**
 * Everything the AI may know. Holds only my own discs and public facts.
 * The other side's face and chutes are deliberately unrepresentable here.
 */
export interface Observation {
  me: Side
  level: Level
  rotation: Record<DialId, number>
  myDelta: Record<DialId, number>
  myFace: Record<DialId, (Disc | null)[]>
  myChutes: Record<ChuteId, Disc[]>
  myTray: Disc[]
  theirTrayCount: number
  locked: DialId | null
  noProgressTurns: number
}

function perDial<T>(f: (d: DialId) => T): Record<DialId, T> {
  return { 1: f(1), 2: f(2), 3: f(3), 4: f(4), 5: f(5) }
}

function disc(s: GameState, id: string): Disc {
  const d = s.discs[id]
  if (!d) throw new Error(`unknown disc ${id}`)
  return { ...d }
}

export function observe(s: GameState, me: Side): Observation {
  const other: Side = me === 'player' ? 'computer' : 'player'
  return {
    me,
    level: s.level,
    rotation: { ...s.rotation },
    myDelta: perDial((d) => (me === 'computer' ? s.delta[d] : 0)),
    myFace: perDial((d) => s.faces[me][d].map((id) => (id === null ? null : disc(s, id)))),
    myChutes: {
      left: s.chutes[me].left.map((id) => disc(s, id)),
      right: s.chutes[me].right.map((id) => disc(s, id)),
    },
    myTray: s.trays[me].map((id) => disc(s, id)),
    theirTrayCount: s.trays[other].length,
    locked: s.locked,
    noProgressTurns: s.noProgressTurns,
  }
}

/** A game state in which only my side exists; the other side is empty. */
export function toSoloState(o: Observation): GameState {
  const s = createEmptyState(BOARD)
  const me = o.me
  s.level = o.level
  s.rotation = { ...o.rotation }
  s.delta = perDial((d) => (me === 'computer' ? o.myDelta[d] : 0))
  const add = (d: Disc): string => {
    s.discs[d.id] = { ...d }
    return d.id
  }
  for (const dial of DIALS) {
    s.faces[me][dial] = o.myFace[dial].map((d) => (d === null ? null : add(d)))
  }
  for (const c of CHUTES) s.chutes[me][c] = o.myChutes[c].map(add)
  s.trays[me] = o.myTray.map(add)
  s.toMove = me
  s.locked = o.locked
  s.noProgressTurns = o.noProgressTurns
  s.active = null
  s.status = { kind: 'playing' }
  s.stepCounter = 0
  return s
}
