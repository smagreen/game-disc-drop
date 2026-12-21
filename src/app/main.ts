// Temporary (Task 10): render a fresh beginner game as a static board.
import { Application } from 'pixi.js'
import { BOARD, createGame } from '../engine'
import type { DialId } from '../engine'
import { createBoardView } from '../render/boardView'
import { fitBoard } from '../render/layout'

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

  const state = createGame({ level: 'beginner', seed: 1 })
  const board = createBoardView(app, BOARD)
  app.stage.addChild(board.root)
  for (const d of [1, 2, 3, 4, 5] as DialId[]) {
    board.dials[d].setRotation(state.rotation[d])
    board.dials[d].setLocked(state.locked === d)
  }
  board.discs.sync(state)

  const fit = (): void => board.setFit(fitBoard(app.screen.width, app.screen.height))
  fit()
  app.renderer.on('resize', fit)
}

void start()
