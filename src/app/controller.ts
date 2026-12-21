// Runs a game: the player's turns from input, the computer's turns from the AI,
// and keeps the board view, animator, HUD and sound in step with the engine.
import { applyRotation, canTurn, createGame, endTurn, startTurn } from '../engine'
import type { CreateOptions, DialId, GameEvent, GameState, Rng, Status } from '../engine'
import type { requestMove } from '../ai/client'
import type { Move } from '../ai/moves'
import { observe } from '../ai/observation'
import type { Animator } from '../render/animator'
import type { BoardView } from '../render/boardView'
import type { Sfx } from '../ui/audio'
import type { Hud } from '../ui/hud'
import type { InputHandlers } from '../ui/input'

/** `intro` is the first-mover announcement, before play starts. */
export type Phase = 'intro' | 'playerTurn' | 'computerThinking' | 'computerTurning' | 'over'

/** Calls `cb` once, on the next frame, with a timestamp in ms (like requestAnimationFrame). */
export type FrameScheduler = (cb: (nowMs: number) => void) => void

export interface ControllerDeps {
  view: BoardView
  animator: Animator
  ai: { requestMove: typeof requestMove }
  hud: Hud
  sfx: Sfx
  rng: Rng
  /** Defaults to requestAnimationFrame. */
  frames?: FrameScheduler
}

export interface Controller {
  start(opts: CreateOptions): void
  readonly phase: Phase
  readonly state: GameState
  /** For bindInput. */
  readonly input: InputHandlers
  onOver(cb: (s: Status) => void): void
}

export const INTRO_MS = 1200
export const MIN_THINK_MS = 600
export const COMPUTER_DEG_PER_S = 120
const TICK_EVERY_DEG = 10
const DRAW_AFTER_TURNS = 30
const DRAW_COUNTDOWN_FROM = 20
const RESULT_MS = 5000
const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]

const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function resultText(s: Status): string {
  if (s.kind !== 'over') return ''
  const r = s.reason
  if (r.type === 'noProgress') return 'Draw: no disc reached a tray in 30 turns'
  if (r.type === 'outOfOrder') {
    return r.side === 'player'
      ? `Out of order (${r.expected} was next): computer wins`
      : 'The computer dropped a disc out of order: you win!'
  }
  return r.side === 'player' ? 'All home: you win!' : 'The computer got all its discs home'
}

export function createController(deps: ControllerDeps): Controller {
  const { view, animator, ai, hud, sfx, rng } = deps
  const frames: FrameScheduler = deps.frames ?? ((cb) => requestAnimationFrame(cb))

  let state: GameState | null = null
  let phase: Phase = 'intro'
  /** Bumped on every start, so callbacks from an earlier game do nothing. */
  let game = 0
  let playerHolding = false
  let tickTravel = 0
  const overCbs: ((s: Status) => void)[] = []

  const current = (): GameState => {
    if (!state) throw new Error('controller not started')
    return state
  }
  const isOver = (): boolean => current().status.kind === 'over'

  animator.onTransfer((e) => {
    sfx.clack()
    if (e.to.kind === 'tray') sfx.thunk()
  })
  animator.onComputerTrayArrival(() => sfx.remoteThunk())

  const syncDials = (): void => {
    const s = current()
    for (const d of DIALS) {
      view.dials[d].setRotation(s.rotation[d])
      view.dials[d].setLocked(s.locked === d)
    }
  }

  /** Apply a turn delta to the active dial, show it, and tick every 10 deg. */
  const turn = (deltaDeg: number): GameEvent[] => {
    const s = current()
    const dial = s.active?.dial
    const before = dial === undefined ? 0 : s.rotation[dial]
    const events = applyRotation(s, deltaDeg)
    animator.push(events)
    syncDials()
    if (dial !== undefined) {
      tickTravel += Math.abs(s.rotation[dial] - before)
      while (tickTravel >= TICK_EVERY_DEG) {
        tickTravel -= TICK_EVERY_DEG
        sfx.tick()
      }
    }
    return events
  }

  const finishGame = (): void => {
    phase = 'over'
    const g = game
    const whenSettled = (): void => {
      if (g !== game) return
      if (animator.busy) {
        frames(whenSettled)
        return
      }
      const status = current().status
      hud.announce(resultText(status), RESULT_MS)
      for (const cb of overCbs) cb(status)
    }
    frames(whenSettled)
  }

  const afterCountedTurn = (): void => {
    const s = current()
    hud.setComputerTray(s.trays.computer.map((id) => s.discs[id]!))
    hud.setDrawCountdown(
      s.noProgressTurns >= DRAW_COUNTDOWN_FROM ? DRAW_AFTER_TURNS - s.noProgressTurns : null,
    )
  }

  /** Whose turn is it now: start it, or end the game. */
  const nextTurn = (): void => {
    if (isOver()) {
      finishGame()
      return
    }
    if (current().toMove === 'player') {
      phase = 'playerTurn'
      hud.setTurn('you')
    } else {
      void computerTurn()
    }
  }

  /** Play one segment at COMPUTER_DEG_PER_S, eased; resolves false if the game ended. */
  const playSegment = (dial: DialId, segment: number, g: number): Promise<boolean> =>
    new Promise((resolve) => {
      const s = current()
      const from = s.rotation[dial]
      const durationMs = (Math.abs(segment) / COMPUTER_DEG_PER_S) * 1000
      let startMs: number | null = null
      const frame = (now: number): void => {
        if (g !== game) return
        startMs ??= now
        const t = durationMs > 0 ? Math.min(1, (now - startMs) / durationMs) : 1
        turn(from + segment * easeInOut(t) - s.rotation[dial])
        if (isOver()) resolve(false)
        else if (t >= 1) resolve(true)
        else frames(frame)
      }
      frames(frame)
    })

  const computerTurn = async (): Promise<void> => {
    const g = game
    const s = current()
    phase = 'computerThinking'
    hud.setTurn('thinking')
    const seed = rng.int(0, 0x7fffffff)
    const [move] = await Promise.all([
      ai.requestMove(observe(s, 'computer'), s.level, seed),
      wait(MIN_THINK_MS),
    ])
    if (g !== game) return
    await playMove(move, g)
  }

  const playMove = async (move: Move, g: number): Promise<void> => {
    const s = current()
    phase = 'computerTurning'
    hud.setTurn('computer')
    startTurn(s, move.dial)
    tickTravel = 0
    for (const segment of move.path) {
      const going = await playSegment(move.dial, segment, g)
      if (g !== game) return
      if (!going) break
    }
    const { counted } = endTurn(s)
    syncDials()
    if (counted) afterCountedTurn()
    nextTurn()
  }

  const input: InputHandlers = {
    grab(dial) {
      if (phase !== 'playerTurn' || !canTurn(current(), 'player', dial)) {
        view.dials[dial].shake()
        return false
      }
      startTurn(current(), dial)
      playerHolding = true
      tickTravel = 0
      return true
    },
    rotate(deltaDeg) {
      if (phase !== 'playerTurn' || !playerHolding) return
      turn(deltaDeg)
      if (isOver()) finishGame()
    },
    release() {
      if (!playerHolding) return
      playerHolding = false
      const { counted } = endTurn(current())
      syncDials()
      if (phase === 'over') return
      if (counted) {
        afterCountedTurn()
        nextTurn()
      }
    },
  }

  return {
    start(opts) {
      game++
      state = createGame(opts)
      phase = 'intro'
      playerHolding = false
      syncDials()
      view.discs.sync(state)
      hud.setComputerTray([])
      hud.setDrawCountdown(null)
      hud.announce(state.toMove === 'player' ? 'You go first' : 'The computer goes first', INTRO_MS)
      const g = game
      setTimeout(() => {
        if (g === game) nextTurn()
      }, INTRO_MS)
    },
    get phase() {
      return phase
    },
    get state() {
      return current()
    },
    input,
    onOver(cb) {
      overCbs.push(cb)
    },
  }
}
