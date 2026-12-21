// Disc Drop: the title screen, level setup, the game on the animated board, and
// the end screen. Dev-only debugging:
//   ?debug=drop|chain|tray&t=ms   set up a drop, run the animation for t ms, then freeze
//   ?screen=setup|howto|game|end  open straight on that screen (for screenshots);
//                                 with end, &result=win|lose|draw
import { Application, UPDATE_PRIORITY } from 'pixi.js'
import { applyRotation, BOARD, createGame, createRng, endTurn, startTurn } from '../engine'
import type { DialId, GameState, Level, Num, Status } from '../engine'
import { requestMove } from '../ai/client'
import { chooseHardOrder } from '../ai/loading'
import { createAnimator } from '../render/animator'
import { createBoardView } from '../render/boardView'
import type { BoardView } from '../render/boardView'
import type { Fit } from '../render/layout'
import { createSfx } from '../ui/audio'
import { createHud, hudLayout } from '../ui/hud'
import { bindInput } from '../ui/input'
import { loadPrefs, savePrefs } from '../ui/prefs'
import {
  createEndScreen,
  createHowToScreen,
  createScreenHost,
  createSetupScreen,
  createTitleScreen,
} from '../ui/screens'
import { endText } from '../ui/text'
import '../ui/styles.css'
import { createController, RESULT_MS } from './controller'
import { createFrameQueue } from './frames'
import type { Controller } from './controller'

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const NUMS: readonly Num[] = [1, 2, 3, 4, 5]

async function start(): Promise<void> {
  const host = document.querySelector<HTMLDivElement>('#app')
  if (!host) return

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

  const prefs = loadPrefs()
  const sfx = createSfx(prefs.muted)
  const rng = createRng(randomSeed())
  const screens = createScreenHost(host)

  // The controller is made below; the HUD buttons only fire once a game is shown.
  let controller: Controller | null = null
  const hud = createHud(host, {
    onMute: () => setMuted(!prefs.muted),
    onRestart: () => playAgain(),
    onMenu: () => {
      controller?.stop()
      showTitle()
    },
  })
  hud.setMuted(prefs.muted)

  const setMuted = (m: boolean): void => {
    prefs.muted = m
    sfx.setMuted(m)
    hud.setMuted(m)
    savePrefs(prefs)
  }

  let fit: Fit = hudLayout(app.screen.width, app.screen.height).fit
  const refit = (): void => {
    const l = hudLayout(app.screen.width, app.screen.height)
    fit = l.fit
    board.setFit(fit)
    hud.layout(l)
  }
  refit()
  app.renderer.on('resize', refit)
  // Pixi only watches `resize`; some browsers report a rotation late or not at all there.
  window.addEventListener('orientationchange', () => {
    app.resize()
    refit()
  })

  if (import.meta.env.DEV) {
    const params = new URLSearchParams(location.search)
    const debug = params.get('debug')
    if (debug) {
      debugScene(board, debug, Number(params.get('t') ?? 90), reducedMotion)
      return // frozen for screenshots
    }
  }

  // Browsers only allow audio after a user gesture.
  const unlockAudio = (): void => sfx.unlock()
  window.addEventListener('pointerdown', unlockAudio, { capture: true })
  window.addEventListener('keydown', unlockAudio, { capture: true })

  // A board to look at behind the menus before any game has started.
  let preview: GameState | null = createGame({ level: prefs.lastLevel === 'normal' ? 'normal' : 'beginner', seed: 1 })
  board.discs.sync(preview)

  // The animator reads the controller's live state. One persistent listener drains the
  // controller's frame callbacks, at high priority so new events are pushed before the
  // animator ticks in the same frame.
  const frameQueue = createFrameQueue()
  app.ticker.add(() => frameQueue.drain(performance.now()), undefined, UPDATE_PRIORITY.HIGH)
  const animator = createAnimator(() => controller!.state, board.discs, {
    reducedMotion,
    effects: board.fx,
  })
  controller = createController({
    view: board,
    animator,
    ai: { requestMove },
    hud,
    sfx,
    rng,
    frames: frameQueue.schedule,
  })
  const game = controller
  // Test hook for the Playwright smoke test: never present in a production build.
  if (import.meta.env.MODE !== 'production') {
    ;(window as unknown as { __discDrop: unknown }).__discDrop = { controller: game, getFit: () => fit }
  }
  // Dial keys and grabs only on the game screen, once a game has started.
  const input = bindInput(app.canvas, () => fit, game.input, {
    enabled: () => preview === null && !screens.showing,
  })

  /** The last game's settings, for Play again and Restart. */
  let last: { level: Level; computerOrder?: Num[] } = { level: prefs.lastLevel }
  let endTimer = 0

  const startGame = (level: Level, computerOrder?: Num[]): void => {
    clearTimeout(endTimer)
    input.reset()
    last = { level, computerOrder }
    prefs.lastLevel = level
    savePrefs(prefs)
    screens.show(null)
    hud.show(level)
    preview = null
    game.start(
      level === 'expert'
        ? { level, seed: randomSeed(), playerOrder: chooseHardOrder(rng), computerOrder }
        : { level, seed: randomSeed() },
    )
  }

  /** Same level, new seed; Expert keeps the order the player gave the computer. */
  const playAgain = (): void => startGame(last.level, last.computerOrder)

  const showTitle = (): void => {
    clearTimeout(endTimer)
    input.reset()
    hud.hide()
    screens.show(
      createTitleScreen({
        lastLevel: prefs.lastLevel,
        onLevel: (level) => (level === 'expert' ? showSetup() : startGame(level)),
        onHowTo: showHowTo,
      }),
    )
  }

  const showHowTo = (): void => screens.show(createHowToScreen({ onBack: showTitle }))

  const showSetup = (): void => {
    const setup = createSetupScreen({
      initialOrder: last.computerOrder ?? rng.shuffle(NUMS),
      rng,
      onStart: (order) => startGame('expert', order),
      onBack: showTitle,
    })
    screens.show(setup.el)
  }

  const showEnd = (status: Status, level: Level): void => {
    const { title, detail } = endText(status, 'player', level)
    const winner = status.kind === 'over' ? status.winner : null
    const outcome = winner === 'player' ? 'win' : winner === null ? 'draw' : 'lose'
    screens.show(createEndScreen({ title, detail, outcome, onAgain: playAgain, onMenu: showTitle }))
  }

  game.onOver((status) => {
    const level = game.state.level
    endTimer = window.setTimeout(() => showEnd(status, level), RESULT_MS)
  })

  app.ticker.add((ticker) => {
    if (!preview) animator.tick(ticker.deltaMS)
    board.tick(ticker.deltaMS)
  })

  let opened = false
  if (import.meta.env.DEV) opened = devScreen(new URLSearchParams(location.search))
  if (!opened) showTitle()

  /** Dev only: open on a given screen for screenshots. */
  function devScreen(params: URLSearchParams): boolean {
    const which = params.get('screen')
    if (which === 'setup') showSetup()
    else if (which === 'howto') showHowTo()
    else if (which === 'game' || which === 'end') {
      const level = (params.get('level') as Level | null) ?? 'beginner'
      if (level === 'expert') startGame(level, rng.shuffle(NUMS))
      else startGame(level)
      if (which === 'end') {
        const result = params.get('result')
        const status: Status =
          result === 'draw'
            ? { kind: 'over', winner: null, reason: { type: 'noProgress' } }
            : result === 'lose'
              ? { kind: 'over', winner: 'computer', reason: { type: 'outOfOrder', side: 'player', disc: 'pA3', expected: 2 } }
              : { kind: 'over', winner: 'player', reason: { type: 'allHome', side: 'player' } }
        game.stop()
        hud.setTurn('over')
        showEnd(status, level)
      }
    } else return false
    return true
  }
}

/** The only use of Math.random: picking seeds (global constraint). */
function randomSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff)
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
