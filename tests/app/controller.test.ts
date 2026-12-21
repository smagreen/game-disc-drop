import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRng } from '../../src/engine'
import type { DialId, GameEvent, Status } from '../../src/engine'
import type { Move } from '../../src/ai/moves'
import { createController } from '../../src/app/controller'
import type { Controller, FrameScheduler } from '../../src/app/controller'
import type { Animator } from '../../src/render/animator'
import type { BoardView } from '../../src/render/boardView'
import type { DialView } from '../../src/render/dialView'
import type { Hud } from '../../src/ui/hud'
import type { Sfx } from '../../src/ui/audio'

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const INTRO_MS = 1200
const FRAME_MS = 16

function fakeDial(): DialView {
  return {
    container: null as never,
    setRotation: vi.fn(),
    setLocked: vi.fn(),
    shake: vi.fn(),
    setGlow: vi.fn(),
    tick: vi.fn(),
    hitTest: () => false,
  }
}

function fakeView(): BoardView {
  const dials = {} as Record<DialId, DialView>
  for (const d of DIALS) dials[d] = fakeDial()
  return {
    root: null as never,
    dials,
    discs: { sync: vi.fn() } as never,
    fx: null as never,
    setFit: vi.fn(),
    tick: vi.fn(),
  }
}

function fakeAnimator(): Animator & { pushed: GameEvent[] } {
  const pushed: GameEvent[] = []
  return {
    pushed,
    push: (events) => pushed.push(...events),
    tick: () => {},
    busy: false,
    onComputerTrayArrival: () => {},
    onTransfer: () => {},
  }
}

function fakeHud(): Hud {
  return {
    setTurn: vi.fn(),
    announce: vi.fn(),
    setComputerTray: vi.fn(),
    setDrawCountdown: vi.fn(),
    setMuted: vi.fn(),
  }
}

function fakeSfx(): Sfx {
  return { tick: vi.fn(), clack: vi.fn(), thunk: vi.fn(), remoteThunk: vi.fn(), setMuted: vi.fn() }
}

/** Frames every 16 ms of (fake) time. */
const frames: FrameScheduler = (cb) => {
  setTimeout(() => cb(Date.now()), FRAME_MS)
}

interface Rig {
  c: Controller
  view: BoardView
  requestMove: ReturnType<typeof vi.fn>
}

/** A started game in its intro; the player moves first with no dial locked. */
function rig(): Rig {
  const view = fakeView()
  const requestMove = vi.fn(
    (): Promise<Move> => Promise.resolve({ dial: 2, path: [90] }),
  )
  const c = createController({
    view,
    animator: fakeAnimator(),
    ai: { requestMove },
    hud: fakeHud(),
    sfx: fakeSfx(),
    rng: createRng(7),
    frames,
  })
  c.start({ level: 'beginner', seed: 1 })
  c.state.toMove = 'player'
  c.state.locked = null
  return { c, view, requestMove }
}

/** The player's input handlers, as bindInput would call them. */
function input(c: Controller) {
  return c.input
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('controller', () => {
  it('starts the player turn after the 1.2 s intro', async () => {
    const { c } = rig()
    expect(c.phase).toBe('intro')
    expect(input(c).grab(1)).toBe(false)
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    expect(c.phase).toBe('playerTurn')
  })

  it('refuses a grab on the locked dial, and shakes it', async () => {
    const { c, view } = rig()
    c.state.locked = 3
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    expect(input(c).grab(3)).toBe(false)
    expect(view.dials[3].shake).toHaveBeenCalled()
    expect(c.state.active).toBeNull()
    expect(input(c).grab(4)).toBe(true)
  })

  it('plays the computer turn after a counted player turn, then hands back', async () => {
    const { c, view, requestMove } = rig()
    await vi.advanceTimersByTimeAsync(INTRO_MS)

    expect(input(c).grab(1)).toBe(true)
    input(c).rotate(30)
    expect(c.state.rotation[1]).toBe(30)
    expect(view.dials[1].setRotation).toHaveBeenLastCalledWith(30)
    input(c).release()
    expect(c.state.locked).toBe(1)
    expect(c.phase).toBe('computerThinking')

    // only an Observation crosses to the AI
    const [obs, level] = requestMove.mock.calls[0] as unknown[]
    expect(obs).toMatchObject({ me: 'computer', locked: 1 })
    expect(obs).not.toHaveProperty('faces')
    expect(level).toBe('beginner')

    // review focus 2: no grabs while the computer thinks or turns
    expect(input(c).grab(3)).toBe(false)
    expect(view.dials[3].shake).toHaveBeenCalledTimes(1)
    expect(c.state.active).toBeNull()

    await vi.advanceTimersByTimeAsync(599)
    expect(c.phase).toBe('computerThinking')
    await vi.advanceTimersByTimeAsync(1 + FRAME_MS)
    expect(c.phase).toBe('computerTurning')
    expect(input(c).grab(3)).toBe(false)
    expect(c.state.active?.dial).toBe(2)

    // 90 deg at 120 deg/s, eased: mid-way it is part-turned
    await vi.advanceTimersByTimeAsync(375)
    expect(c.state.rotation[2]).toBeGreaterThan(20)
    expect(c.state.rotation[2]).toBeLessThan(70)

    await vi.advanceTimersByTimeAsync(500)
    expect(c.phase).toBe('playerTurn')
    expect(c.state.rotation[2]).toBe(90)
    expect(c.state.locked).toBe(2)
    expect(c.state.toMove).toBe('player')
    expect(view.dials[2].setLocked).toHaveBeenLastCalledWith(true)
    expect(input(c).grab(2)).toBe(false)
    expect(input(c).grab(1)).toBe(true)
  })

  it('does not start the computer turn for an uncounted player turn', async () => {
    const { c, requestMove } = rig()
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    input(c).grab(1)
    input(c).rotate(3)
    input(c).rotate(-3)
    input(c).release()
    expect(c.phase).toBe('playerTurn')
    expect(c.state.toMove).toBe('player')
    expect(requestMove).not.toHaveBeenCalled()
  })

  it('ignores rotation after an out-of-order loss mid-drag, and reports the end', async () => {
    const { c } = rig()
    const over: Status[] = []
    c.onOver((s) => over.push(s))
    // pA2 waits in dial 5's 234 deg slot, just short of the tray exit, ahead of pA1
    const s = c.state
    s.chutes.player.left = s.chutes.player.left.filter((id) => id !== 'pA2')
    s.faces.player[5][3] = 'pA2'
    await vi.advanceTimersByTimeAsync(INTRO_MS)

    expect(input(c).grab(5)).toBe(true)
    input(c).rotate(10)
    expect(c.phase).toBe('over')
    expect(c.state.status).toMatchObject({ kind: 'over', winner: 'computer' })
    const rotation = c.state.rotation[5]

    input(c).rotate(20)
    input(c).rotate(-45)
    expect(c.state.rotation[5]).toBe(rotation)
    input(c).release()
    expect(c.state.active).toBeNull()
    expect(input(c).grab(1)).toBe(false)

    await vi.advanceTimersByTimeAsync(5 * FRAME_MS)
    expect(over).toHaveLength(1)
    expect(over[0]).toMatchObject({ kind: 'over', winner: 'computer' })
  })
})
