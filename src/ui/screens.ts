// The menu screens, as DOM overlays on the canvas: title and level select, Expert
// setup, How to play, and the end screen. Each builder returns its element; a
// ScreenHost shows one at a time.
import { isAllowedOrder, suggestAlternative } from '../ai/loading'
import { DRAW_AFTER_TURNS } from '../engine'
import type { Level, Num, Rng } from '../engine'
import { discToken } from './hud'
import { LEVELS } from './text'

export interface ScreenHost {
  /** Replace the current screen; null shows the game alone. */
  show(screen: HTMLElement | null): void
  /** True while a screen (not the game alone) is shown. */
  readonly showing: boolean
}

export function createScreenHost(host: HTMLElement): ScreenHost {
  let current: HTMLElement | null = null
  return {
    show(screen) {
      current?.remove()
      current = screen
      if (!screen) return
      host.appendChild(screen)
      screen.querySelector<HTMLElement>('[autofocus]')?.focus()
    },
    get showing() {
      return current !== null
    },
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

function button(label: string, action: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `btn ${cls}`.trim(), label)
  b.type = 'button'
  b.dataset.action = action
  b.addEventListener('click', onClick)
  return b
}

function screen(name: string): { root: HTMLElement; card: HTMLElement } {
  const root = el('div', `screen screen--${name}`)
  const card = el('div', 'screen-card glass')
  root.append(card)
  return { root, card }
}

// ---- title ----------------------------------------------------------------------

export interface TitleOptions {
  lastLevel: Level
  onLevel(level: Level): void
  onHowTo(): void
}

export function createTitleScreen(o: TitleOptions): HTMLElement {
  const { root, card } = screen('title')
  const logo = el('h1', 'logo')
  logo.innerHTML = 'Disc <span>Drop</span>'
  const tagline = el('p', 'tagline', 'Turn the dials. Drop your discs home, 1 to 5.')
  const levels = el('div', 'levels')
  for (const l of LEVELS) {
    const b = el('button', 'level')
    b.type = 'button'
    b.dataset.level = l.level
    b.append(el('span', 'level-name', l.name), el('span', 'level-desc', l.description))
    if (l.level === o.lastLevel) {
      b.classList.add('is-last')
      b.append(el('span', 'level-tag', 'Last played'))
      b.autofocus = true
    }
    b.addEventListener('click', () => o.onLevel(l.level))
    levels.append(b)
  }
  card.append(logo, tagline, levels, button('How to play', 'howto', 'btn--ghost', o.onHowTo))
  return root
}

// ---- Expert setup ---------------------------------------------------------------

export interface SetupOptions {
  initialOrder: Num[]
  rng: Rng
  /** Called with the computer's loading order, first to drop first. */
  onStart(computerOrder: Num[]): void
  onBack(): void
}

export interface SetupScreen {
  readonly el: HTMLElement
  /** The computer's order as currently arranged, first to drop first. */
  readonly order: Num[]
}

export function createSetupScreen(o: SetupOptions): SetupScreen {
  let order = [...o.initialOrder]
  const { root, card } = screen('setup')
  card.append(
    el('h2', '', "Load the computer's chute"),
    el('p', 'lead', 'Drag the discs into the order they drop. The computer has to get them into its tray 1 to 5, so make it hard.'),
  )
  const rail = el('div', 'order-rail')
  const row = el('div', 'order')
  row.setAttribute('role', 'list')
  row.setAttribute('aria-label', "The computer's discs, first to drop first")
  rail.append(el('span', 'order-end', 'Drops first'), row, el('span', 'order-end', 'Drops last'))
  const blocked = el('p', 'blocked')
  blocked.dataset.role = 'blocked'
  const suggest = button('', 'suggest', 'btn--link', () => setOrder(suggestAlternative(order)))
  blocked.append("This order can't be sorted on this board. Try: ", suggest)
  const shuffle = button('Shuffle', 'shuffle', 'btn--ghost', () => setOrder(o.rng.shuffle(order)))
  const start = button('Start', 'start', 'btn--primary', () => {
    if (isAllowedOrder(order)) o.onStart([...order])
  })
  const actions = el('div', 'actions')
  actions.append(button('Back', 'back', 'btn--ghost', o.onBack), shuffle, start)
  card.append(
    rail,
    blocked,
    el('p', 'note', "The computer has loaded your chute too. You'll see its order when the game starts."),
    actions,
  )

  let dragging: Num | null = null

  const move = (n: Num, to: number): void => {
    const next = order.filter((x) => x !== n)
    next.splice(Math.max(0, Math.min(next.length, to)), 0, n)
    setOrder(next as Num[], n)
  }

  const render = (focus?: Num): void => {
    row.replaceChildren()
    for (const n of order) {
      const tile = discToken('A', n, 'order-disc')
      tile.dataset.disc = String(n)
      tile.tabIndex = 0
      tile.setAttribute('role', 'listitem')
      tile.setAttribute('aria-label', `Disc ${n}. Arrow keys move it.`)
      tile.classList.toggle('is-dragging', dragging === n)
      row.append(tile)
      if (focus === n) tile.focus()
    }
    const ok = isAllowedOrder(order)
    start.disabled = !ok
    blocked.hidden = ok
    if (!ok) suggest.textContent = suggestAlternative(order).join(' ')
  }

  function setOrder(next: Num[], focus?: Num): void {
    order = [...next]
    render(focus)
  }

  /** The index the dragged disc belongs at, from the pointer's x among the tiles. */
  const indexAt = (x: number): number => {
    const tiles = [...row.querySelectorAll<HTMLElement>('[data-disc]')].filter(
      (t) => Number(t.dataset.disc) !== dragging,
    )
    return tiles.filter((t) => {
      const r = t.getBoundingClientRect()
      return x > r.left + r.width / 2
    }).length
  }

  row.addEventListener('pointerdown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-disc]')
    if (!tile) return
    dragging = Number(tile.dataset.disc) as Num
    row.setPointerCapture?.(e.pointerId)
    render()
    e.preventDefault()
  })
  row.addEventListener('pointermove', (e) => {
    if (dragging === null) return
    const to = indexAt(e.clientX)
    if (order.indexOf(dragging) !== to) move(dragging, to)
  })
  const drop = (): void => {
    if (dragging === null) return
    dragging = null
    render()
  }
  row.addEventListener('pointerup', drop)
  row.addEventListener('pointercancel', drop)
  row.addEventListener('keydown', (e) => {
    const tile = (e.target as HTMLElement).closest<HTMLElement>('[data-disc]')
    if (!tile || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    const n = Number(tile.dataset.disc) as Num
    move(n, order.indexOf(n) + (e.key === 'ArrowLeft' ? -1 : 1))
    e.preventDefault()
  })

  render()
  start.autofocus = true
  return {
    el: root,
    get order() {
      return [...order]
    },
  }
}

// ---- How to play ------------------------------------------------------------------

const ART = {
  turn: `<svg viewBox="0 0 120 80" aria-hidden="true">
    <circle class="art-dial" cx="44" cy="40" r="28"/>
    <circle class="art-slot" cx="44" cy="17" r="6"/><circle class="art-disc" cx="44" cy="17" r="5"/>
    <circle class="art-slot" cx="67" cy="40" r="6"/><circle class="art-slot" cx="21" cy="40" r="6"/>
    <path class="art-arrow" d="M80 18a40 40 0 0 1 4 30"/><path class="art-arrow" d="M79 44l5 5 4-6"/>
    <path class="art-channel" d="M100 30v28"/><circle class="art-slot" cx="100" cy="64" r="6"/>
  </svg>`,
  tray: `<svg viewBox="0 0 120 80" aria-hidden="true">
    <rect class="art-tray" x="8" y="44" width="104" height="26" rx="13"/>
    <circle class="art-disc" cx="24" cy="57" r="9"/><text x="24" y="61">1</text>
    <circle class="art-disc" cx="46" cy="57" r="9"/><text x="46" y="61">2</text>
    <circle class="art-disc" cx="68" cy="57" r="9"/><text x="68" y="61">3</text>
    <circle class="art-disc art-disc--bad" cx="90" cy="22" r="9"/><text x="90" y="26">5</text>
    <path class="art-cross" d="M80 8l20 28m0-28L80 36"/>
  </svg>`,
  lock: `<svg viewBox="0 0 120 80" aria-hidden="true">
    <circle class="art-dial art-dial--locked" cx="60" cy="40" r="30"/>
    <rect class="art-lock" x="50" y="38" width="20" height="16" rx="3"/>
    <path class="art-lock-loop" d="M54 38v-6a6 6 0 0 1 12 0v6"/>
  </svg>`,
  faces: `<svg viewBox="0 0 120 80" aria-hidden="true">
    <rect class="art-face" x="18" y="10" width="52" height="60" rx="8"/>
    <rect class="art-face art-face--back" x="50" y="16" width="52" height="60" rx="8"/>
    <circle class="art-disc" cx="40" cy="40" r="9"/><text x="40" y="44">1</text>
    <circle class="art-disc art-disc--them" cx="82" cy="46" r="9"/>
  </svg>`,
}

export function createHowToScreen(o: { onBack(): void }): HTMLElement {
  const { root, card } = screen('howto')
  card.append(el('h2', '', 'How to play'))
  const steps: [string, string, string][] = [
    [
      ART.turn,
      'Turn a dial',
      'Drag any dial round, either way, as far as you like (or press 1 to 5, then the arrow keys and Enter). When a disc lines up with an exit and an empty slot waits on the other side, it drops through.',
    ],
    [
      ART.tray,
      'Home in order',
      'Get your discs into your tray at the bottom, 1 to 5. A disc that lands out of order loses the game for its owner at once, even on the other player’s turn. First to get all their discs home wins.',
    ],
    [
      ART.lock,
      'Locked dial',
      'The dial just turned is locked for the other player’s next turn. Any movement counts as a turn, even a small nudge.',
    ],
    [
      ART.faces,
      'Two faces',
      'The computer plays the back of the same board, so every turn moves both sides. You only see your own discs; the computer’s tray is shown beside the board.',
    ],
  ]
  const list = el('ol', 'howto-steps')
  for (const [art, title, body] of steps) {
    const li = el('li', 'howto-step')
    const pic = el('div', 'howto-art')
    pic.innerHTML = art
    const text = el('div', '')
    text.append(el('h3', '', title), el('p', '', body))
    li.append(pic, text)
    list.append(li)
  }
  const extra = el('p', 'note')
  extra.textContent =
    `If no disc reaches either tray for ${DRAW_AFTER_TURNS} turns in a row, it's a draw. ` +
    'Normal has two colours, each in its own chute, each 1 to 5. In Expert you load the computer’s chute and it loads yours.'
  const back = button('Back', 'back', 'btn--primary', o.onBack)
  back.autofocus = true
  card.append(list, extra, back)
  return root
}

// ---- end --------------------------------------------------------------------------

export interface EndOptions {
  title: string
  detail: string
  /** Colours the heading. */
  outcome: 'win' | 'lose' | 'draw'
  onAgain(): void
  onMenu(): void
}

export function createEndScreen(o: EndOptions): HTMLElement {
  const { root, card } = screen('end')
  root.classList.add(`is-${o.outcome}`)
  const again = button('Play again', 'again', 'btn--primary', o.onAgain)
  again.autofocus = true
  const actions = el('div', 'actions')
  actions.append(button('Menu', 'menu', 'btn--ghost', o.onMenu), again)
  card.append(el('h2', 'end-title', o.title), el('p', 'end-detail', o.detail), actions)
  return root
}
