// Temporary (Tasks 10-11): a fresh beginner game on the animated board.
// Dev-only debugging:
//   key D            spin dial 1 by a full turn at 180 deg/s (drops a chute disc, then 1>2)
//   ?debug=drop|chain|tray&t=ms   set up a drop, run the animation for t ms, then freeze
import { Application } from 'pixi.js'
import { applyRotation, BOARD, createGame, endTurn, startTurn } from '../engine'
import type { DialId, GameState } from '../engine'
import { createAnimator } from '../render/animator'
import { createBoardView } from '../render/boardView'
import { fitBoard } from '../render/layout'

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
  const state = createGame({ level: 'beginner', seed: 1 })
  const board = createBoardView(app, BOARD, { reducedMotion })
  app.stage.addChild(board.root)
  const animator = createAnimator(() => state, board.discs, {
    reducedMotion,
    effects: board.fx,
  })
  const showDials = (): void => {
    for (const d of DIALS) {
      board.dials[d].setRotation(state.rotation[d])
      board.dials[d].setLocked(state.locked === d)
    }
  }
  showDials()
  board.discs.sync(state)

  const fit = (): void => board.setFit(fitBoard(app.screen.width, app.screen.height))
  fit()
  app.renderer.on('resize', fit)

  let spin: (dt: number) => void = () => {}
  const frame = (dt: number): void => {
    spin(dt) // before the animator, so new events are claimed before drawing
    animator.tick(dt)
    board.tick(dt)
  }

  if (import.meta.env.DEV) {
    const debug = new URLSearchParams(location.search).get('debug')
    if (debug) {
      const t = Number(new URLSearchParams(location.search).get('t') ?? 90)
      debugScene(debug, state, (events) => animator.push(events))
      showDials()
      for (let at = 0; at < t; at += 10) frame(Math.min(10, t - at))
      return // frozen for screenshots
    }
    spin = spinKey(state, (events) => animator.push(events), showDials)
  }
  app.ticker.add((ticker) => frame(ticker.deltaMS))
}

/** Dev only: make the player able to turn dial 1 regardless of the seed. */
function letPlayerTurn(s: GameState): void {
  s.toMove = 'player'
  s.locked = null
}

function debugScene(
  kind: string,
  s: GameState,
  push: (e: ReturnType<typeof applyRotation>) => void,
): void {
  letPlayerTurn(s)
  if (kind === 'tray') {
    // pA1 waits in dial 5's 234 deg slot, just short of the tray exit
    s.chutes.player.left.shift()
    s.faces.player[5][3] = 'pA1'
    startTurn(s, 5)
    push(applyRotation(s, 10))
  } else {
    startTurn(s, 1)
    push(applyRotation(s, kind === 'chain' ? 360 : 105))
  }
  endTurn(s)
}

/** Dev only: key D spins dial 1 a full turn; returns the per-frame step. */
function spinKey(
  s: GameState,
  push: (e: ReturnType<typeof applyRotation>) => void,
  showDials: () => void,
): (dt: number) => void {
  let left = 0
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'd' || left > 0 || s.status.kind !== 'playing') return
    letPlayerTurn(s)
    startTurn(s, 1)
    left = 360
  })
  return (dt) => {
    if (left <= 0) return
    const delta = Math.min(left, (180 * dt) / 1000)
    left -= delta
    push(applyRotation(s, delta))
    if (left <= 0 && s.active) endTurn(s)
    showDials()
  }
}

void start()
