// Runs a game: the player's turns from input, the computer's turns from the AI,
// and keeps the board view, animator, HUD and sound in step with the engine.
import { applyRotation, canTurn, createGame, DRAW_AFTER_TURNS, endTurn, startTurn } from '../engine'
import type { CreateOptions, DialId, GameEvent, GameState, Rng, Status } from '../engine'
import type { requestMove } from '../ai/client'
import { chooseMove } from '../ai/levels'
import type { Move } from '../ai/moves'
import { observe } from '../ai/observation'
import type { Animator } from '../render/animator'
import type { BoardView } from '../render/boardView'
import type { Sfx } from '../ui/audio'
import type { Hud } from '../ui/hud'
import { endText } from '../ui/text'
import type { InputHandlers } from '../ui/input'
import type { FrameScheduler } from './frames'

export type { FrameScheduler } from './frames'

/** `intro` is the first-mover announcement, before play starts. */
export type Phase = 'intro' | 'playerTurn' | 'computerThinking' | 'computerTurning' | 'over'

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
  /** Abandon the current game (e.g. back to the menu): nothing more happens in it. */
  stop(): void
}

export const INTRO_MS = 1200
export const MIN_THINK_MS = 600
export const COMPUTER_DEG_PER_S = 120
/** Fresh AI requests after a move that did not count, before a forced move. */
export const MAX_MOVE_RETRIES = 3
/** The forced move: always counted, since the dial ends somewhere new. */
const FORCED_SWEEP_DEG = 10
const TICK_EVERY_DEG = 10
/** The HUD counts down the last 10 turns before a draw. */
const DRAW_COUNTDOWN_FROM = DRAW_AFTER_TURNS - 10
/** How long the result is announced over the board before the end screen opens. */
export const RESULT_MS = 1500
const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]

const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function createController(deps: ControllerDeps): Controller {
  const { view, animator, ai, hud, sfx, rng } = deps
  const frames: FrameScheduler = deps.frames ?? ((cb) => requestAnimationFrame(cb))

  let state: GameState | null = null
  let phase: Phase = 'intro'
  /** Bumped on every start, so callbacks from an earlier game do nothing. */
  let game = 0
  let playerHolding = false
  let tickTravel = 0
  /** Computer discs shown in the HUD tray panel: those whose arrival has played. */
  let shownTray: string[] = []
  const overCbs: ((s: Status) => void)[] = []

  const current = (): GameState => {
    if (!state) throw new Error('controller not started')
    return state
  }
  const isOver = (): boolean => current().status.kind === 'over'

  animator.onTransfer((e) => {
    if (e.to.kind !== 'tray') sfx.clack()
  })
  animator.onLand((e) => {
    if (e.to.kind === 'tray') sfx.thunk()
  })
  const showComputerTray = (ids: readonly string[]): void => {
    const s = current()
    shownTray = [...ids]
    hud.setComputerTray(shownTray.map((id) => s.discs[id]!))
  }
  // The panel changes with the sound, not ahead of the animation.
  animator.onComputerTrayArrival((disc) => {
    sfx.remoteThunk()
    showComputerTray([...shownTray, disc])
  })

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
    hud.setTurn('over')
    hud.setDrawCountdown(null)
    const g = game
    const whenSettled = (): void => {
      if (g !== game) return
      if (animator.busy) {
        frames(whenSettled)
        return
      }
      const { status, level, trays } = current()
      // Everything has played by now; the final tray may hold a disc no counted turn showed.
      showComputerTray(trays.computer)
      hud.announce(endText(status, 'player', level).title, RESULT_MS)
      for (const cb of overCbs) cb(status)
    }
    frames(whenSettled)
  }

  const afterCountedTurn = (): void => {
    const s = current()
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
      computerTurn().catch((err: unknown) => console.error('computer turn failed', err))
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

  /** Ask the AI (in its worker) for a move; on failure, choose on the main thread. */
  const think = async (): Promise<Move> => {
    const s = current()
    phase = 'computerThinking'
    hud.setTurn('thinking')
    const o = observe(s, 'computer')
    const seed = rng.int(0, 0x7fffffff)
    const move = ai.requestMove(o, s.level, seed).catch((err: unknown) => {
      console.error('AI worker failed; choosing on the main thread', err)
      return chooseMove(o, s.level, rng)
    })
    const [chosen] = await Promise.all([move, wait(MIN_THINK_MS)])
    return chosen
  }

  /**
   * The computer's turn. A move that does not count (a there-and-back with no
   * transfer) leaves the computer to move: ask again with a fresh seed, up to
   * MAX_MOVE_RETRIES times, then force a short sweep, which always counts.
   */
  const computerTurn = async (): Promise<void> => {
    const g = game
    for (let attempt = 0; attempt <= MAX_MOVE_RETRIES; attempt++) {
      const move = await think()
      if (g !== game) return
      const counted = await playMove(move, g)
      if (g !== game) return
      if (counted || isOver()) {
        nextTurn()
        return
      }
    }
    const s = current()
    const dial = DIALS.find((d) => canTurn(s, 'computer', d))
    if (dial === undefined) throw new Error('no dial the computer can turn')
    await playMove({ dial, path: [FORCED_SWEEP_DEG] }, g)
    if (g !== game) return
    nextTurn()
  }

  /** Play a move on the board; resolves whether it counted as a turn. */
  const playMove = async (move: Move, g: number): Promise<boolean> => {
    const s = current()
    phase = 'computerTurning'
    hud.setTurn('computer')
    startTurn(s, move.dial)
    tickTravel = 0
    for (const segment of move.path) {
      const going = await playSegment(move.dial, segment, g)
      if (g !== game) return false
      if (!going) break
    }
    const { counted } = endTurn(s)
    syncDials()
    if (counted) afterCountedTurn()
    return counted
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
      animator.reset()
      syncDials()
      view.discs.sync(state)
      showComputerTray([])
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
    stop() {
      game++
      phase = 'over'
      playerHolding = false
    },
  }
}
