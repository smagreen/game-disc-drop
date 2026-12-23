// Sound effects, synthesized with Web Audio (no asset files). Browsers block audio
// until a user gesture, so the AudioContext is made (or resumed) by `unlock`, which
// main calls on the first pointer or key press. Until then every sound is silent.

/** Sound effects. */
export interface Sfx {
  /** A detent click, every 10 deg of dial travel. */
  tick(): void
  /** A disc starts to drop along a channel. */
  clack(): void
  /** A disc lands in the player's tray. */
  thunk(): void
  /** A disc lands in the computer's (unseen) tray. */
  remoteThunk(): void
  setMuted(m: boolean): void
}

export interface WebSfx extends Sfx {
  /** Create or resume the AudioContext; call from a user gesture. */
  unlock(): void
}

const MASTER_GAIN = 0.5
/** Ticks closer together than this are dropped, so a fast drag doesn't buzz. */
const MIN_TICK_GAP_S = 0.025

export function createSfx(muted = false): WebSfx {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let noise: AudioBuffer | null = null
  let lastTick = -Infinity

  const ready = (): AudioContext | null =>
    ctx && master && !muted && ctx.state === 'running' ? ctx : null

  /** A short burst of band-passed noise: the body of clicks and clacks. */
  const noiseBurst = (c: AudioContext, at: number, freq: number, q: number, gain: number, decayS: number): void => {
    const src = c.createBufferSource()
    src.buffer = noise
    const band = c.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = freq
    band.Q.value = q
    const env = c.createGain()
    env.gain.setValueAtTime(gain, at)
    env.gain.exponentialRampToValueAtTime(0.0001, at + decayS)
    src.connect(band).connect(env).connect(master!)
    src.start(at)
    src.stop(at + decayS + 0.02)
  }

  /** A pitched blip that falls from `fromHz` to `toHz`: the weight of a landing. */
  const tone = (c: AudioContext, at: number, fromHz: number, toHz: number, gain: number, decayS: number): void => {
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(fromHz, at)
    osc.frequency.exponentialRampToValueAtTime(toHz, at + decayS)
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, at)
    env.gain.exponentialRampToValueAtTime(gain, at + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, at + decayS)
    osc.connect(env).connect(master!)
    osc.start(at)
    osc.stop(at + decayS + 0.02)
  }

  return {
    unlock() {
      try {
        if (!ctx) {
          const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          if (!Ctor) return
          ctx = new Ctor()
          master = ctx.createGain()
          master.gain.value = MASTER_GAIN
          master.connect(ctx.destination)
          const len = Math.floor(ctx.sampleRate * 0.2)
          noise = ctx.createBuffer(1, len, ctx.sampleRate)
          const data = noise.getChannelData(0)
          // fixed pseudo-noise (no Math.random): a cheap LCG is plenty for a click
          let x = 12345
          for (let i = 0; i < len; i++) {
            x = (x * 1103515245 + 12345) & 0x7fffffff
            data[i] = (x / 0x3fffffff - 1) * 0.9
          }
        }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      } catch {
        ctx = null // audio unavailable: stay silent
      }
    },
    tick() {
      const c = ready()
      if (!c || c.currentTime - lastTick < MIN_TICK_GAP_S) return
      lastTick = c.currentTime
      // Wide enough a band to carry some energy; about 5 dB under the clack (it was
      // about 20 dB under, and too quiet to hear while playing).
      noiseBurst(c, c.currentTime, 2600, 2, 0.6, 0.03)
    },
    clack() {
      const c = ready()
      if (!c) return
      const t = c.currentTime
      noiseBurst(c, t, 1400, 3, 0.5, 0.05)
      tone(c, t, 900, 500, 0.12, 0.05)
    },
    thunk() {
      const c = ready()
      if (!c) return
      const t = c.currentTime
      tone(c, t, 190, 70, 0.7, 0.22)
      noiseBurst(c, t, 420, 1.5, 0.35, 0.08)
    },
    remoteThunk() {
      const c = ready()
      if (!c) return
      const t = c.currentTime
      tone(c, t, 120, 50, 0.3, 0.3)
    },
    setMuted(m) {
      muted = m
    },
  }
}
