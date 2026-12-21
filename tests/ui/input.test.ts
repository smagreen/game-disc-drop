// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BOARD } from '../../src/engine'
import { bindInput, pointerAngle, unwrapDelta } from '../../src/ui/input'
import type { InputBinding } from '../../src/ui/input'
import type { Fit } from '../../src/render/layout'

describe('unwrapDelta', () => {
  it('stays continuous across 0 degrees', () => {
    expect(unwrapDelta(350, 10)).toBe(20)
    expect(unwrapDelta(10, 350)).toBe(-20)
  })

  it('maps a half turn to +180', () => {
    expect(unwrapDelta(0, 180)).toBe(180)
  })

  it('sums to 720 over two full pointer circles', () => {
    let total = 0
    let prev = 0
    for (let k = 1; k <= 144; k++) {
      const next = (k * 5) % 360
      total += unwrapDelta(prev, next)
      prev = next
    }
    expect(total).toBe(720)
  })
})

describe('pointerAngle', () => {
  const d1 = BOARD.dials[1]

  it('is 0 at the top of dial 1', () => {
    expect(pointerAngle(d1, d1.cx, d1.cy - 40)).toBe(0)
  })

  it('is 90 to the right of dial 1', () => {
    expect(pointerAngle(d1, d1.cx + 40, d1.cy)).toBeCloseTo(90, 9)
  })
})

describe('bindInput keyboard', () => {
  const fit: Fit = { scale: 1, offsetX: 0, offsetY: 0 }
  let binding: InputBinding | null = null

  function setup(opts: { canGrab?: boolean } = {}) {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const handlers = {
      grab: vi.fn(() => opts.canGrab ?? true),
      rotate: vi.fn(),
      release: vi.fn(),
    }
    const state = { enabled: true }
    binding = bindInput(el, () => fit, handlers, { enabled: () => state.enabled })
    return { handlers, state }
  }

  /** Dispatches a keydown (from `target`, bubbling to window); true if it was prevented. */
  function key(k: string, target: EventTarget = window, init: KeyboardEventInit = {}): boolean {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(e)
    return e.defaultPrevented
  }

  afterEach(() => {
    binding?.dispose()
    binding = null
    document.body.innerHTML = ''
  })

  it('grabs with a digit, turns with the arrows, lets go with Enter', () => {
    const { handlers } = setup()
    expect(key('2')).toBe(true)
    expect(handlers.grab).toHaveBeenCalledWith(2)
    expect(key('ArrowRight')).toBe(true)
    expect(key('ArrowLeft', window, { shiftKey: true })).toBe(true)
    expect(handlers.rotate.mock.calls).toEqual([[5], [-1]])
    expect(key('Enter')).toBe(true)
    expect(handlers.release).toHaveBeenCalledTimes(1)
  })

  it('does not prevent Enter when no dial is held', () => {
    const { handlers } = setup()
    expect(key('Enter')).toBe(false)
    expect(handlers.release).not.toHaveBeenCalled()
  })

  it('does not prevent Enter after a refused grab', () => {
    const { handlers } = setup({ canGrab: false })
    key('3')
    expect(key('Enter')).toBe(false)
    expect(handlers.release).not.toHaveBeenCalled()
  })

  it('ignores digits, arrows and Enter while not enabled (a menu is showing)', () => {
    const { handlers, state } = setup()
    state.enabled = false
    expect(key('1')).toBe(false)
    expect(key('ArrowRight')).toBe(false)
    expect(key('Enter')).toBe(false)
    expect(handlers.grab).not.toHaveBeenCalled()
    expect(handlers.rotate).not.toHaveBeenCalled()
  })

  it('leaves keys typed into an input or select alone', () => {
    const { handlers } = setup()
    for (const tag of ['input', 'select'] as const) {
      const target = document.createElement(tag)
      document.body.appendChild(target)
      expect(key('1', target)).toBe(false)
      expect(key('Enter', target)).toBe(false)
    }
    expect(handlers.grab).not.toHaveBeenCalled()
  })

  it('leaves Enter on a focused button to the button when no dial is held', () => {
    const { handlers } = setup()
    const btn = document.createElement('button')
    document.body.appendChild(btn)
    expect(key('Enter', btn)).toBe(false)
    expect(handlers.release).not.toHaveBeenCalled()
  })

  // Playtest bug: with Restart focused, Enter restarted the game instead of ending the turn.
  it('with a dial held by key, Enter on a focused button lets go of the dial, not the button', () => {
    const { handlers } = setup()
    const btn = document.createElement('button')
    document.body.appendChild(btn)
    const clicked = vi.fn()
    btn.addEventListener('click', clicked)
    // digits and arrows still work after clicking (and so focusing) a HUD button
    expect(key('1', btn)).toBe(true)
    expect(key('ArrowRight', btn)).toBe(true)
    expect(handlers.rotate).toHaveBeenCalledWith(5)
    expect(key('Enter', btn)).toBe(true) // prevented: the browser won't activate the button
    expect(handlers.release).toHaveBeenCalledTimes(1)
    expect(clicked).not.toHaveBeenCalled()
    // once let go, Enter belongs to the button again
    expect(key('Enter', btn)).toBe(false)
  })

  it('reset() drops a keyboard hold, so it does not carry into the next game', () => {
    const { handlers } = setup()
    key('1')
    binding!.reset()
    expect(key('ArrowRight')).toBe(false)
    expect(key('Enter')).toBe(false)
    expect(handlers.rotate).not.toHaveBeenCalled()
    expect(handlers.release).not.toHaveBeenCalled()
    // the same dial can be grabbed again
    key('1')
    expect(handlers.grab).toHaveBeenCalledTimes(2)
  })

  it('drops a keyboard hold once input is disabled', () => {
    const { handlers, state } = setup()
    key('1')
    state.enabled = false
    key('ArrowRight')
    state.enabled = true
    expect(key('ArrowRight')).toBe(false)
    expect(handlers.rotate).not.toHaveBeenCalled()
  })
})
