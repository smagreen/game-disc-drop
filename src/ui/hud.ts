// The heads-up display around the board (DOM over the canvas): turn indicator,
// the computer's tray, the draw countdown, and mute, restart and menu buttons.
// On wide screens it is a glass column beside the board; in portrait, bars above
// and below it. `hudLayout` decides both where the board goes and where the HUD goes.
import type { Disc, Level } from '../engine'
import { BOARD_H, BOARD_W, fitBoard } from '../render/layout'
import type { Fit } from '../render/layout'
import { countdownText, levelName, turnText } from './text'
import type { TurnShown } from './text'

/** The heads-up display around the board. */
export interface Hud {
  /** 'over' once the game has ended, so the turn line stops saying whose turn it is. */
  setTurn(t: TurnShown): void
  /** A transient centred message, shown for `ms`. */
  announce(text: string, ms: number): void
  /** The computer's tray is public: its discs are shown beside the board. */
  setComputerTray(discs: Disc[]): void
  /** Turns left before a draw, or null to hide the countdown. */
  setDrawCountdown(turnsLeft: number | null): void
  setMuted(m: boolean): void
}

export interface HudActions {
  onMute(): void
  onRestart(): void
  onMenu(): void
}

export interface GameHud extends Hud {
  readonly el: HTMLElement
  /** Show the HUD for a new game at this level. */
  show(level: Level): void
  hide(): void
  layout(l: HudLayout): void
}

export interface HudLayout {
  /** Where the board is drawn. */
  fit: Fit
  wide: boolean
  /** Wide only: the side column's top-left corner, in CSS px. */
  panel: { x: number; y: number } | null
  /** The board's rectangle on screen, in CSS px. */
  board: { x: number; y: number; w: number; h: number }
}

export const PANEL_W = 260
const GAP = 24
const TOP_BAR = 64
/** Room for two rows of the 10-disc tray (Normal) beside the buttons. */
const BOTTOM_BAR = 104
const WIDE_MIN_W = 720

/** Side column when the view is landscape and wide enough; bars otherwise. */
export function hudLayout(viewW: number, viewH: number): HudLayout {
  const wide = viewW >= viewH && viewW >= WIDE_MIN_W
  if (wide) {
    const fit = fitBoard(Math.max(1, viewW - PANEL_W - 2 * GAP), viewH)
    const boardW = BOARD_W * fit.scale
    // centre the board and the column together
    const x0 = Math.max(0, (viewW - (boardW + GAP + PANEL_W)) / 2)
    const placed: Fit = { ...fit, offsetX: x0 }
    const board = { x: x0, y: fit.offsetY, w: boardW, h: BOARD_H * fit.scale }
    return { fit: placed, wide, panel: { x: x0 + boardW + GAP, y: Math.max(16, board.y) }, board }
  }
  const fit = fitBoard(viewW, Math.max(1, viewH - TOP_BAR - BOTTOM_BAR))
  const placed: Fit = { ...fit, offsetY: fit.offsetY + TOP_BAR }
  const board = { x: placed.offsetX, y: placed.offsetY, w: BOARD_W * fit.scale, h: BOARD_H * fit.scale }
  return { fit: placed, wide, panel: null, board }
}

const ICONS = {
  sound:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none"/></svg>',
  muted:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5m0-5l-5 5" fill="none"/></svg>',
  restart:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12a7 7 0 1 0 2.1-5" fill="none"/><path d="M4 3v5h5" fill="none"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" fill="none"/></svg>',
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

/** A small glass disc token, as on the board. */
export function discToken(colour: 'A' | 'B', n: number | string, cls = ''): HTMLElement {
  const d = el('span', `disc disc--${colour} ${cls}`.trim(), String(n))
  return d
}

function iconButton(action: string, label: string, icon: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'hud-btn')
  b.type = 'button'
  b.dataset.action = action
  b.setAttribute('aria-label', label)
  b.title = label
  b.innerHTML = icon
  b.addEventListener('click', onClick)
  return b
}

export function createHud(host: HTMLElement, actions: HudActions): GameHud {
  const root = el('div', 'hud')
  root.hidden = true
  const side = el('div', 'hud-panel glass')
  const top = el('div', 'hud-bar hud-bar--top')
  const bottom = el('div', 'hud-bar hud-bar--bottom')

  const level = el('div', 'hud-level')
  const turn = el('div', 'hud-turn')
  turn.setAttribute('role', 'status')
  const countdown = el('div', 'hud-countdown')
  countdown.hidden = true
  const trayBox = el('div', 'hud-tray')
  const trayLabel = el('div', 'hud-label', "Computer's tray")
  const tray = el('div', 'hud-tray-slots')
  trayBox.append(trayLabel, tray)
  const mute = iconButton('mute', 'Mute', ICONS.sound, actions.onMute)
  const buttons = el('div', 'hud-buttons')
  buttons.append(
    mute,
    iconButton('restart', 'Restart', ICONS.restart, actions.onRestart),
    iconButton('menu', 'Menu', ICONS.menu, actions.onMenu),
  )
  const banner = el('div', 'hud-banner')
  banner.setAttribute('aria-live', 'polite')
  root.append(side, top, bottom, banner)
  host.appendChild(root)

  let traySize = 5
  let bannerTimer = 0
  let wide: boolean | null = null

  const renderTray = (discs: Disc[]): void => {
    tray.replaceChildren()
    for (let i = 0; i < traySize; i++) {
      const d = discs[i]
      tray.append(d ? discToken(d.colour, d.n) : el('span', 'disc disc--empty'))
    }
  }

  return {
    el: root,
    show(lv) {
      traySize = lv === 'normal' ? 10 : 5
      level.textContent = levelName(lv)
      renderTray([])
      countdown.hidden = true
      turn.textContent = ''
      banner.textContent = ''
      root.hidden = false
    },
    hide() {
      root.hidden = true
      banner.textContent = ''
    },
    layout(l) {
      if (wide !== l.wide) {
        wide = l.wide
        root.classList.toggle('hud--wide', l.wide)
        if (l.wide) side.append(level, turn, countdown, trayBox, buttons)
        else {
          top.append(level, turn, countdown)
          bottom.append(trayBox, buttons)
        }
      }
      if (l.panel) {
        side.style.left = `${l.panel.x}px`
        side.style.top = `${l.panel.y}px`
      }
      banner.style.left = `${l.board.x}px`
      banner.style.width = `${l.board.w}px`
      banner.style.top = `${l.board.y + l.board.h * 0.3}px`
    },
    setTurn(t) {
      turn.textContent = turnText(t)
      turn.dataset.turn = t
    },
    announce(text, ms) {
      banner.textContent = text
      banner.classList.remove('is-shown')
      void banner.offsetWidth // restart the fade-in
      banner.classList.add('is-shown')
      clearTimeout(bannerTimer)
      bannerTimer = window.setTimeout(() => banner.classList.remove('is-shown'), ms)
    },
    setComputerTray(discs) {
      renderTray(discs)
    },
    setDrawCountdown(n) {
      countdown.hidden = n === null
      if (n !== null) countdown.textContent = countdownText(n)
    },
    setMuted(m) {
      mute.innerHTML = m ? ICONS.muted : ICONS.sound
      mute.setAttribute('aria-label', m ? 'Unmute' : 'Mute')
      mute.title = m ? 'Unmute' : 'Mute'
      mute.setAttribute('aria-pressed', String(m))
    },
  }
}
