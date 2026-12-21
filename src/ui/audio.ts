/** Sound effects. Implemented in Task 13. */
export interface Sfx {
  /** A detent click, every 10 deg of dial travel. */
  tick(): void
  /** A disc starts to drop. */
  clack(): void
  /** A disc lands in the player's tray. */
  thunk(): void
  /** A disc lands in the computer's (unseen) tray. */
  remoteThunk(): void
  setMuted(m: boolean): void
}
