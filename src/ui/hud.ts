import type { Disc } from '../engine'

/** The heads-up display around the board. Implemented in Task 13. */
export interface Hud {
  setTurn(t: 'you' | 'computer' | 'thinking'): void
  /** A transient centred message, shown for `ms`. */
  announce(text: string, ms: number): void
  /** The computer's tray is public: its discs are shown beside the board. */
  setComputerTray(discs: Disc[]): void
  /** Turns left before a draw, or null to hide the countdown. */
  setDrawCountdown(turnsLeft: number | null): void
  setMuted(m: boolean): void
}
