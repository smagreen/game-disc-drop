// A Beginner game against the computer on the animated board.
// Dev-only debugging:
//   ?debug=drop|chain|tray&t=ms   set up a drop, run the animation for t ms, then freeze
import { Application, UPDATE_PRIORITY } from 'pixi.js'
import { applyRotation, BOARD, createGame, createRng, endTurn, startTurn } from '../engine'
import type { DialId, GameState } from '../engine'
import { requestMove } from '../ai/client'
import { createAnimator } from '../render/animator'
import { createBoardView } from '../render/boardView'
import type { BoardView } from '../render/boardView'
import { fitBoard } from '../render/layout'
import type { Fit } from '../render/layout'
import type { Sfx } from '../ui/audio'
import type { Hud } from '../ui/hud'
import { bindInput } from '../ui/input'
import { createController } from './controller'
import { createFrameQueue } from './frames'
import type { Controller } from './controller'

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]

async function start(): Promise<void> {
  const host = document.querySelector<HTMLDivElement>('#app')
  if (!host) return
  document.body.style.margin = '0'
  document.body.style.background = '#0d1117'
  document.body.style.overflow = 'hidden'

  const app = new Application()
  await app.init({
    background: '#0d1117',
    resizeTo: window,
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  })
  host.appendChild(app.canvas)

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const board = createBoardView(app, BOARD, { reducedMotion })
  app.stage.addChild(board.root)

  let fit: Fit = fitBoard(app.screen.width, app.screen.height)
  const refit = (): void => {
    fit = fitBoard(app.screen.width, app.screen.height)
    board.setFit(fit)
  }
  refit()
  app.renderer.on('resize', refit)

  if (import.meta.env.DEV) {
    const params = new URLSearchParams(location.search)
    const debug = params.get('debug')
    if (debug) {
      debugScene(board, debug, Number(params.get('t') ?? 90), reducedMotion)
      return // frozen for screenshots
    }
  }

  // The animator reads the controller's live state; the controller is made just below.
  // One persistent listener drains the controller's frame callbacks, at high priority
  // so new events are pushed before the animator ticks in the same frame.
  const frameQueue = createFrameQueue()
  app.ticker.add(() => frameQueue.drain(performance.now()), undefined, UPDATE_PRIORITY.HIGH)
  let controller: Controller | null = null
  const animator = createAnimator(() => controller!.state, board.discs, {
    reducedMotion,
    effects: board.fx,
  })
  controller = createController({
    view: board,
    animator,
    ai: { requestMove },
    hud: createTextHud(host),
    sfx: silentSfx,
    rng: createRng(randomSeed()),
    frames: frameQueue.schedule,
  })
  controller.start({ level: 'beginner', seed: randomSeed() })
  bindInput(app.canvas, () => fit, controller.input)

  app.ticker.add((ticker) => {
    animator.tick(ticker.deltaMS)
    board.tick(ticker.deltaMS)
  })
}

/** The only use of Math.random: picking seeds (global constraint). */
function randomSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff)
}

const silentSfx: Sfx = {
  tick() {},
  clack() {},
  thunk() {},
  remoteThunk() {},
  setMuted() {},
}

/** A stand-in HUD (Task 13 replaces it): plain text over the board. */
function createTextHud(host: HTMLElement): Hud {
  const box = document.createElement('div')
  box.style.cssText =
    'position:fixed;top:8px;left:0;right:0;text-align:center;pointer-events:none;' +
    'font:14px system-ui,sans-serif;color:#bdf2ff;text-shadow:0 0 6px #000'
  const banner = document.createElement('div')
  banner.style.cssText = 'font-size:20px;font-weight:600;min-height:26px'
  const status = document.createElement('div')
  box.append(banner, status)
  host.appendChild(box)

  let turn = ''
  let tray = 0
  let countdown: number | null = null
  let bannerTimer = 0
  const render = (): void => {
    const parts = [turn, `Computer's tray: ${tray}/5`]
    if (countdown !== null) parts.push(`Draw in ${countdown} turns`)
    status.textContent = parts.filter(Boolean).join('  ·  ')
  }
  return {
    setTurn(t) {
      turn = t === 'you' ? 'Your turn' : t === 'thinking' ? 'Computer is thinking…' : "Computer's turn"
      render()
    },
    announce(text, ms) {
      banner.textContent = text
      clearTimeout(bannerTimer)
      bannerTimer = window.setTimeout(() => (banner.textContent = ''), ms)
    },
    setComputerTray(discs) {
      tray = discs.length
      render()
    },
    setDrawCountdown(n) {
      countdown = n
      render()
    },
    setMuted() {},
  }
}

/** Dev only: set up a drop on a fresh game, run `t` ms of animation, then freeze. */
function debugScene(
  board: BoardView,
  kind: string,
  t: number,
  reducedMotion: boolean,
): void {
  const s: GameState = createGame({ level: 'beginner', seed: 1 })
  const animator = createAnimator(() => s, board.discs, { reducedMotion, effects: board.fx })
  board.discs.sync(s)
  s.toMove = 'player'
  s.locked = null
  if (kind === 'tray') {
    // pA1 waits in dial 5's 234 deg slot, just short of the tray exit
    s.chutes.player.left.shift()
    s.faces.player[5][3] = 'pA1'
    startTurn(s, 5)
    animator.push(applyRotation(s, 10))
  } else {
    startTurn(s, 1)
    animator.push(applyRotation(s, kind === 'chain' ? 360 : 105))
  }
  endTurn(s)
  for (const d of DIALS) {
    board.dials[d].setRotation(s.rotation[d])
    board.dials[d].setLocked(s.locked === d)
  }
  for (let at = 0; at < t; at += 10) {
    animator.tick(Math.min(10, t - at))
    board.tick(Math.min(10, t - at))
  }
}

void start()
