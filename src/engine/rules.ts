import type { TransferEvent } from './resolve'
import type { GameState } from './state'
import type { Side } from './types'

/** Stub: Task 6 replaces this with the real rules. */
export function judgeStep(s: GameState, events: TransferEvent[], _mover: Side): void {
  if (!s.active) return
  s.active.trayArrivals += events.filter((e) => e.to.kind === 'tray').length
}

/** Stub: Task 6 replaces this with the real draw check. */
export function checkDraw(_s: GameState): void {}
