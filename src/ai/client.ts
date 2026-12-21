// Main-thread side of the AI worker.
import type { Level } from '../engine'
import type { Move } from './moves'
import type { Observation } from './observation'
import type { MoveReply, MoveRequest } from './worker'

interface Pending {
  resolve(m: Move): void
  reject(err: unknown): void
}

let worker: Worker | null = null
let nextId = 0
const pending = new Map<number, Pending>()

function getWorker(): Worker {
  if (worker) return worker
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (e: MessageEvent<MoveReply>) => {
    const p = pending.get(e.data.id)
    pending.delete(e.data.id)
    p?.resolve(e.data.move)
  }
  w.onerror = (e) => {
    for (const p of pending.values()) p.reject(e)
    pending.clear()
    w.terminate()
    worker = null
  }
  worker = w
  return w
}

/** The computer's move for this observation, chosen in a worker with a seeded Rng. */
export function requestMove(o: Observation, level: Level, seed: number): Promise<Move> {
  return new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    const req: MoveRequest = { id, o, level, seed }
    getWorker().postMessage(req)
  })
}
