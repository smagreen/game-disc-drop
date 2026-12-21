import type { DialId } from '../engine'
import type { Observation } from './observation'

export interface Move {
  dial: DialId
  path: number[]
}

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const THERE_AND_BACK = [30, 60, 90]

export function generateMoves(o: Observation): Move[] {
  const moves: Move[] = []
  for (const dial of DIALS) {
    if (o.locked === dial) continue
    for (let a = 10; a <= 180; a += 10) {
      moves.push({ dial, path: [a] }, { dial, path: [-a] })
    }
    for (const a of THERE_AND_BACK) {
      moves.push({ dial, path: [a, -a] }, { dial, path: [-a, a] })
    }
  }
  return moves
}
