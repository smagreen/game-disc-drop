import { describe, expect, it } from 'vitest'
import { createFrameQueue } from '../../src/app/frames'

describe('createFrameQueue', () => {
  it('runs each scheduled callback once, with the drain time', () => {
    const q = createFrameQueue()
    const seen: number[] = []
    q.schedule((t) => seen.push(t))
    q.schedule((t) => seen.push(t + 1))
    q.drain(100)
    q.drain(116)
    expect(seen).toEqual([100, 101])
  })

  it('runs a callback scheduled during a drain on the next drain, not the current one', () => {
    const q = createFrameQueue()
    const runs: number[] = []
    const loop = (t: number): void => {
      runs.push(t)
      q.schedule(loop)
    }
    q.schedule(loop)
    q.drain(1)
    expect(runs).toEqual([1])
    q.drain(2)
    expect(runs).toEqual([1, 2])
  })
})
