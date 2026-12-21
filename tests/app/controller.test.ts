import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRng } from '../../src/engine'
import type { DialId, GameEvent, Status, TransferEvent } from '../../src/engine'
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

interface FakeAnimator extends Animator {
  pushed: GameEvent[]
  /** `busy` reads true this many more times. */
  busyReads: number
  transferCbs: ((e: TransferEvent) => void)[]
  landCbs: ((e: TransferEvent) => void)[]
  trayCbs: ((disc: string) => void)[]
}

function fakeAnimator(): FakeAnimator {
  const a: FakeAnimator = {
    pushed: [],
    busyReads: 0,
    transferCbs: [],
    landCbs: [],
    trayCbs: [],
    push: (events) => a.pushed.push(...events),
    tick: () => {},
    get busy() {
      if (a.busyReads <= 0) return false
      a.busyReads--
      return true
    },
    onComputerTrayArrival: (cb) => a.trayCbs.push(cb),
    onTransfer: (cb) => a.transferCbs.push(cb),
    onLand: (cb) => a.landCbs.push(cb),
    reset: vi.fn(),
  }
  return a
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
  animator: FakeAnimator
  hud: Hud
  sfx: Sfx
  requestMove: ReturnType<typeof vi.fn>
}

/** A started game in its intro; the player moves first with no dial locked. */
function rig(ai: () => Promise<Move> = () => Promise.resolve({ dial: 2, path: [90] })): Rig {
  const view = fakeView()
  const animator = fakeAnimator()
  const hud = fakeHud()
  const sfx = fakeSfx()
  const requestMove = vi.fn(ai)
  const c = createController({
    view,
    animator,
    ai: { requestMove },
    hud,
    sfx,
    rng: createRng(7),
    frames,
  })
  c.start({ level: 'beginner', seed: 1 })
  c.state.toMove = 'player'
  c.state.locked = null
  return { c, view, animator, hud, sfx, requestMove }
}

/** A counted player turn: dial 1 by 30 deg. */
function playerTurn(c: Controller): void {
  expect(c.input.grab(1)).toBe(true)
  c.input.rotate(30)
  c.input.release()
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
    const { c, hud } = rig()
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

    expect(hud.setTurn).toHaveBeenLastCalledWith('over')

    await vi.advanceTimersByTimeAsync(5 * FRAME_MS)
    expect(over).toHaveLength(1)
    expect(over[0]).toMatchObject({ kind: 'over', winner: 'computer' })
    expect(hud.announce).toHaveBeenLastCalledWith('You lose', expect.any(Number))
  })

  it('stops: an abandoned game plays no computer turn and reports no end', async () => {
    const { c, requestMove } = rig()
    const over: Status[] = []
    c.onOver((st) => over.push(st))
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    playerTurn(c)
    c.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(c.phase).toBe('over')
    expect(input(c).grab(2)).toBe(false)
    // the request already in flight is ignored: nothing is turned, no retry is asked
    expect(requestMove).toHaveBeenCalledTimes(1)
    expect(c.state.toMove).toBe('computer')
    expect(over).toHaveLength(0)
  })

  it('waits for the animator to settle before reporting the end', async () => {
    const { c, animator } = rig()
    const over: Status[] = []
    c.onOver((st) => over.push(st))
    const s = c.state
    s.chutes.player.left = s.chutes.player.left.filter((id) => id !== 'pA2')
    s.faces.player[5][3] = 'pA2'
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    animator.busyReads = 10
    input(c).grab(5)
    input(c).rotate(10)
    expect(c.phase).toBe('over')

    await vi.advanceTimersByTimeAsync(9 * FRAME_MS)
    expect(over).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(3 * FRAME_MS)
    expect(over).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(10 * FRAME_MS)
    expect(over).toHaveLength(1)
  })

  it('chooses on the main thread when the AI worker fails', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { c, requestMove } = rig(() => Promise.reject(new Error('worker died')))
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    playerTurn(c)
    expect(c.phase).toBe('computerThinking')

    await vi.advanceTimersByTimeAsync(5000)
    expect(requestMove).toHaveBeenCalledTimes(1)
    expect(errors).toHaveBeenCalled()
    expect(c.phase).toBe('playerTurn')
    expect(c.state.toMove).toBe('player')
    expect(c.state.locked).not.toBe(1)
    expect(c.state.locked).not.toBeNull()
    errors.mockRestore()
  })

  it('asks again with fresh seeds after an uncounted move, then forces a sweep', async () => {
    const { c, requestMove } = rig(() => Promise.resolve({ dial: 2, path: [30, -30] }))
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    playerTurn(c)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(requestMove).toHaveBeenCalledTimes(4)
    const seeds = requestMove.mock.calls.map((call) => (call as unknown[])[2])
    expect(new Set(seeds).size).toBe(4)
    // dial 1 is locked by the player, so the forced sweep turns dial 2
    expect(c.phase).toBe('playerTurn')
    expect(c.state.locked).toBe(2)
    expect(c.state.rotation[2]).toBe(10)
    expect(c.state.toMove).toBe('player')
  })

  it('stops the computer move at once when the computer loses mid-turn', async () => {
    const { c } = rig(() => Promise.resolve({ dial: 5, path: [90] }))
    const over: Status[] = []
    c.onOver((st) => over.push(st))
    // cA2 waits in dial 5's 234 deg slot (no delta), ahead of cA1
    const s = c.state
    s.toMove = 'computer'
    s.delta[5] = 0
    s.chutes.computer.left = s.chutes.computer.left.filter((id) => id !== 'cA2')
    s.faces.computer[5][3] = 'cA2'
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    expect(c.phase).toBe('computerThinking')

    await vi.advanceTimersByTimeAsync(2000)
    expect(c.phase).toBe('over')
    expect(c.state.status).toMatchObject({ kind: 'over', winner: 'player' })
    expect(c.state.rotation[5]).toBeGreaterThan(0)
    expect(c.state.rotation[5]).toBeLessThan(90)
    expect(c.state.active).toBeNull()
    expect(over).toHaveLength(1)
    expect(input(c).grab(1)).toBe(false)
  })

  it('shows the draw countdown from 20 turns without progress', async () => {
    const { c, hud } = rig()
    c.state.noProgressTurns = 18
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    playerTurn(c)
    expect(hud.setDrawCountdown).toHaveBeenLastCalledWith(null) // 19

    await vi.advanceTimersByTimeAsync(2000) // the computer's turn: 20
    expect(c.phase).toBe('playerTurn')
    expect(c.state.noProgressTurns).toBe(20)
    expect(hud.setDrawCountdown).toHaveBeenLastCalledWith(10)
  })

  it('updates the computer tray panel as each computer disc arrives (with its sound)', async () => {
    const { c, hud, animator, sfx } = rig()
    expect(hud.setComputerTray).toHaveBeenLastCalledWith([])
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    for (const cb of animator.trayCbs) cb('cA1')
    expect(sfx.remoteThunk).toHaveBeenCalledTimes(1)
    expect(hud.setComputerTray).toHaveBeenLastCalledWith([c.state.discs.cA1])
    for (const cb of animator.trayCbs) cb('cA2')
    expect(hud.setComputerTray).toHaveBeenLastCalledWith([c.state.discs.cA1, c.state.discs.cA2])
    // a new game starts with an empty panel
    c.start({ level: 'beginner', seed: 2 })
    expect(hud.setComputerTray).toHaveBeenLastCalledWith([])
    for (const cb of animator.trayCbs) cb('cA1')
    expect(hud.setComputerTray).toHaveBeenLastCalledWith([c.state.discs.cA1])
  })

  it('at the end, shows every computer tray disc and hides the draw countdown', async () => {
    const { c, hud } = rig(() => Promise.resolve({ dial: 5, path: [90] }))
    const over: Status[] = []
    c.onOver((st) => over.push(st))
    // cA1-cA4 are home; cA5 waits in dial 5's 162 deg slot (no delta): +78 deg drops it
    const s = c.state
    s.delta[5] = 0
    s.chutes.computer.left = []
    s.trays.computer = ['cA1', 'cA2', 'cA3', 'cA4']
    s.faces.computer[5][2] = 'cA5'
    s.noProgressTurns = 25
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    playerTurn(c) // 26 turns: the countdown shows 4
    expect(hud.setDrawCountdown).toHaveBeenLastCalledWith(4)

    await vi.advanceTimersByTimeAsync(3000)
    expect(c.state.status).toMatchObject({ kind: 'over', winner: 'computer', reason: { type: 'allHome' } })
    expect(over).toHaveLength(1)
    const lastTray = vi.mocked(hud.setComputerTray).mock.lastCall?.[0]
    expect(lastTray?.map((d) => d.id)).toEqual(['cA1', 'cA2', 'cA3', 'cA4', 'cA5'])
    expect(hud.setDrawCountdown).toHaveBeenLastCalledWith(null)
  })

  it('ticks every 10 deg of turning, and wires the animator sound hooks', async () => {
    const { c, animator, sfx } = rig()
    await vi.advanceTimersByTimeAsync(INTRO_MS)
    input(c).grab(1)
    input(c).rotate(25)
    expect(sfx.tick).toHaveBeenCalledTimes(2)
    input(c).rotate(-5)
    expect(sfx.tick).toHaveBeenCalledTimes(3)
    input(c).release()

    // the computer's 90 deg turn ticks 9 more times
    await vi.advanceTimersByTimeAsync(2000)
    expect(sfx.tick).toHaveBeenCalledTimes(12)

    const transfer = (to: TransferEvent['to']): TransferEvent => ({
      type: 'transfer',
      step: 1,
      side: 'player',
      disc: 'pA1',
      from: { kind: 'slot', side: 'player', dial: 5, slot: 3 },
      to,
    })
    // a channel transfer clacks as it starts; a tray drop thunks when it lands
    for (const cb of animator.transferCbs) cb(transfer({ kind: 'slot', side: 'player', dial: 2, slot: 0 }))
    for (const cb of animator.landCbs) cb(transfer({ kind: 'slot', side: 'player', dial: 2, slot: 0 }))
    expect(sfx.clack).toHaveBeenCalledTimes(1)
    expect(sfx.thunk).not.toHaveBeenCalled()
    for (const cb of animator.transferCbs) cb(transfer({ kind: 'tray', side: 'player' }))
    expect(sfx.clack).toHaveBeenCalledTimes(1)
    expect(sfx.thunk).not.toHaveBeenCalled()
    for (const cb of animator.landCbs) cb(transfer({ kind: 'tray', side: 'player' }))
    expect(sfx.thunk).toHaveBeenCalledTimes(1)
    for (const cb of animator.trayCbs) cb('cA1')
    expect(sfx.remoteThunk).toHaveBeenCalledTimes(1)
  })
})
