// Saved preferences: mute and the last level chosen, in localStorage. Storage can be
// missing or blocked (private windows, site-data settings), so nothing here throws.
import type { Level } from '../engine'

export interface Prefs {
  muted: boolean
  lastLevel: Level
}

const KEY = 'disc-drop:prefs'
const LEVELS: readonly Level[] = ['beginner', 'normal', 'expert']
const defaults = (): Prefs => ({ muted: false, lastLevel: 'beginner' })

/** localStorage, or null where reading it throws. */
function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** `storage` defaults to localStorage; pass null for none. */
export function loadPrefs(storage: Storage | null = browserStorage()): Prefs {
  const p = defaults()
  if (!storage) return p
  try {
    const raw: unknown = JSON.parse(storage.getItem(KEY) ?? 'null')
    if (typeof raw !== 'object' || raw === null) return p
    const { muted, lastLevel } = raw as Record<string, unknown>
    if (typeof muted === 'boolean') p.muted = muted
    if (LEVELS.includes(lastLevel as Level)) p.lastLevel = lastLevel as Level
  } catch {
    // unreadable: keep the defaults
  }
  return p
}

export function savePrefs(p: Prefs, storage: Storage | null = browserStorage()): void {
  if (!storage) return
  try {
    storage.setItem(KEY, JSON.stringify({ muted: p.muted, lastLevel: p.lastLevel }))
  } catch {
    // full or blocked: the preference just isn't remembered
  }
}
