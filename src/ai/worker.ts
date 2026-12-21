// Web worker: chooses the computer's move off the main thread.
// It receives only an Observation, never the game state (spec 5).
import { createRng } from '../engine'
import type { Level } from '../engine'
import { chooseMove } from './levels'
import type { Move } from './moves'
import type { Observation } from './observation'

export interface MoveRequest {
  id: number
  o: Observation
  level: Level
  seed: number
}

export interface MoveReply {
  id: number
  move: Move
}

self.onmessage = (e: MessageEvent<MoveRequest>): void => {
  const { id, o, level, seed } = e.data
  const reply: MoveReply = { id, move: chooseMove(o, level, createRng(seed)) }
  self.postMessage(reply)
}
