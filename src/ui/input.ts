// Pointer and keyboard input for turning dials. The angle maths is pure; bindInput
// is the only part that touches the DOM.
import { BOARD, clockAngle, norm } from '../engine'
import type { DialGeo, DialId, Geometry } from '../engine'
import { screenToBoard } from '../render/layout'
import type { Fit } from '../render/layout'

export interface InputHandlers {
  /** Try to take hold of a dial; false if it cannot be turned now. */
  grab(dial: DialId): boolean
  /** Turn the held dial by this many degrees (clockwise positive). */
  rotate(deltaDeg: number): void
  release(): void
}

export interface InputOptions {
  /** True only while the game screen is showing; keys and grabs are ignored otherwise. */
  enabled: () => boolean
  geo?: Geometry
}

export interface InputBinding {
  /** Forget any held dial without releasing it (the game it belonged to is gone). */
  reset(): void
  /** Remove every listener. */
  dispose(): void
}

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const KEY_STEP_DEG = 5
const FINE_KEY_STEP_DEG = 1
/** Pointer moves this close to a dial's centre are ignored: the angle is unstable there. */
const DEAD_ZONE = 10

/** Clock angle of board point (bx, by) seen from the dial's centre. */
export function pointerAngle(dial: DialGeo, bx: number, by: number): number {
  return clockAngle(bx - dial.cx, by - dial.cy)
}

/** The shortest signed turn from one angle to another, in (-180, 180]. */
export function unwrapDelta(prevAngle: number, nextAngle: number): number {
  const d = norm(nextAngle - prevAngle)
  return d > 180 ? d - 360 : d
}

/**
 * Keys that belong to the focused element: everything typed into a field, and
 * Enter on a button (it activates it) unless a dial is held by key, when Enter
 * lets go of the dial instead. Digits and arrows on a button still turn dials,
 * so clicking a HUD button (which focuses it) does not disable the keys.
 */
const keyBelongsToTarget = (e: KeyboardEvent, dialHeldByKey: boolean): boolean => {
  const t = e.target
  if (!(t instanceof HTMLElement)) return false
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) || t.isContentEditable) return true
  return t.tagName === 'BUTTON' && e.key === 'Enter' && !dialHeldByKey
}

/**
 * Drag a dial round with the pointer, or use the keyboard: keys 1-5 grab a dial,
 * ArrowLeft / ArrowRight turn it 5 deg anticlockwise / clockwise (1 deg with Shift),
 * Enter lets go of a held dial. Only while `enabled()`; keys typed into a form field,
 * and Enter on a focused button while no dial is held by key, are left to them.
 */
export function bindInput(
  el: HTMLElement,
  fitRef: () => Fit,
  handlers: InputHandlers,
  { enabled, geo = BOARD }: InputOptions,
): InputBinding {
  let held: { by: 'pointer'; id: number; dial: DialGeo; angle: number } | { by: 'key'; dial: DialId } | null =
    null

  const boardPoint = (e: PointerEvent): { x: number; y: number } => {
    const rect = el.getBoundingClientRect()
    return screenToBoard(fitRef(), e.clientX - rect.left, e.clientY - rect.top)
  }
  const dialAt = (x: number, y: number): DialGeo | undefined =>
    DIALS.map((d) => geo.dials[d]).find((d) => Math.hypot(x - d.cx, y - d.cy) <= d.r)

  const letGo = (): void => {
    if (!held) return
    held = null
    handlers.release()
  }

  /** Forget the hold without calling release. */
  const drop = (): void => {
    const was = held
    held = null // first: releasing capture fires lostpointercapture
    if (was?.by === 'pointer' && el.hasPointerCapture?.(was.id)) el.releasePointerCapture(was.id)
  }

  const onDown = (e: PointerEvent): void => {
    if (held || !enabled()) return
    const p = boardPoint(e)
    const dial = dialAt(p.x, p.y)
    if (!dial || !handlers.grab(dial.id)) return
    held = { by: 'pointer', id: e.pointerId, dial, angle: pointerAngle(dial, p.x, p.y) }
    el.setPointerCapture?.(e.pointerId)
    e.preventDefault()
  }
  const onMove = (e: PointerEvent): void => {
    if (held?.by !== 'pointer' || held.id !== e.pointerId) return
    const p = boardPoint(e)
    if (Math.hypot(p.x - held.dial.cx, p.y - held.dial.cy) < DEAD_ZONE) return
    const angle = pointerAngle(held.dial, p.x, p.y)
    const delta = unwrapDelta(held.angle, angle)
    held.angle = angle
    if (delta !== 0) handlers.rotate(delta)
  }
  const onUp = (e: PointerEvent): void => {
    if (held?.by === 'pointer' && held.id === e.pointerId) letGo()
  }
  const onKey = (e: KeyboardEvent): void => {
    if (!enabled()) {
      drop()
      return
    }
    if (held?.by === 'pointer' || keyBelongsToTarget(e, held?.by === 'key')) return
    if (e.key >= '1' && e.key <= '5') {
      const dial = Number(e.key) as DialId
      if (held?.dial === dial) return
      letGo()
      if (handlers.grab(dial)) held = { by: 'key', dial }
    } else if (held && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const step = e.shiftKey ? FINE_KEY_STEP_DEG : KEY_STEP_DEG
      handlers.rotate(e.key === 'ArrowLeft' ? -step : step)
    } else if (held && e.key === 'Enter') {
      letGo()
    } else {
      return
    }
    e.preventDefault()
  }

  el.style.touchAction = 'none'
  el.addEventListener('pointerdown', onDown)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerup', onUp)
  el.addEventListener('pointercancel', onUp)
  el.addEventListener('lostpointercapture', onUp)
  window.addEventListener('keydown', onKey)
  return {
    reset: drop,
    dispose() {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('lostpointercapture', onUp)
      window.removeEventListener('keydown', onKey)
    },
  }
}
