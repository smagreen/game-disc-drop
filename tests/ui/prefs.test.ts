import { describe, expect, it } from 'vitest'
import { loadPrefs, savePrefs } from '../../src/ui/prefs'

/** A Map-backed Storage. */
function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() {
      return m.size
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  }
}

function throwingStorage(): Storage {
  const fail = (): never => {
    throw new Error('storage blocked')
  }
  return { length: 0, clear: fail, getItem: fail, key: fail, removeItem: fail, setItem: fail }
}

const DEFAULTS = { muted: false, lastLevel: 'beginner' }

describe('prefs', () => {
  it('defaults with no storage', () => {
    expect(loadPrefs(null)).toEqual(DEFAULTS)
  })

  it('defaults when reading throws, and saving never throws', () => {
    expect(loadPrefs(throwingStorage())).toEqual(DEFAULTS)
    expect(() => savePrefs({ muted: true, lastLevel: 'expert' }, throwingStorage())).not.toThrow()
    expect(() => savePrefs({ muted: true, lastLevel: 'expert' }, null)).not.toThrow()
  })

  it('round-trips a save', () => {
    const st = memoryStorage()
    savePrefs({ muted: true, lastLevel: 'normal' }, st)
    expect(loadPrefs(st)).toEqual({ muted: true, lastLevel: 'normal' })
  })

  it('ignores stored values it does not understand', () => {
    const st = memoryStorage()
    st.setItem('disc-drop:prefs', 'not json')
    expect(loadPrefs(st)).toEqual(DEFAULTS)
    st.setItem('disc-drop:prefs', JSON.stringify({ muted: 'yes', lastLevel: 'impossible' }))
    expect(loadPrefs(st)).toEqual(DEFAULTS)
    st.setItem('disc-drop:prefs', JSON.stringify({ muted: true }))
    expect(loadPrefs(st)).toEqual({ muted: true, lastLevel: 'beginner' })
  })
})
