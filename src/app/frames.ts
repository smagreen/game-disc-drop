// A one-shot frame scheduler driven by a single per-frame drain, so a callback
// that schedules itself runs once per frame, never repeatedly within one.

/** Calls `cb` once, on the next frame, with a timestamp in ms (like requestAnimationFrame). */
export type FrameScheduler = (cb: (nowMs: number) => void) => void

export interface FrameQueue {
  schedule: FrameScheduler
  /** Run the callbacks scheduled before this call; ones they schedule wait for the next drain. */
  drain(nowMs: number): void
}

export function createFrameQueue(): FrameQueue {
  const queue: ((nowMs: number) => void)[] = []
  return {
    schedule: (cb) => {
      queue.push(cb)
    },
    drain(nowMs) {
      for (const cb of queue.splice(0)) cb(nowMs)
    },
  }
}
