// Event-driven disc animation (spec 6.3). Pure: no Pixi, no DOM. It moves sprites
// only through the DiscLayer interface, so it can be tested with a recording fake.
//
// The engine has already applied every event by the time it is pushed here, so the
// animator shows the board slightly behind the engine and catches up:
//   - a disc with queued events is held where its first queued event starts
//     (its chute place, or the exit point of the slot it leaves);
//   - a disc in flight is owned by its drop (and tray bounce);
//   - every other disc is left to DiscLayer.sync, i.e. exactly at its engine location.
// Nothing is ever drawn somewhere the engine did not put the disc.
import { BOARD } from '../engine'
import type { ChuteId, Colour, GameEvent, GameState, Geometry, Location, TransferEvent } from '../engine'
import type { DiscLayer } from './discLayer'
import { chutePoint, polar, slotPoint, trayPoint } from './layout'
import type { Point } from './layout'

export interface Animator {
  /** Queue engine events; only player-side transfers are drawn. */
  push(events: GameEvent[]): void
  tick(dtMs: number): void
  readonly busy: boolean
  /** Fired (in event order) for computer tray transfers; nothing is drawn for them. */
  onComputerTrayArrival(cb: (disc: string) => void): void
  /** Fired when a player transfer starts animating (for audio). */
  onTransfer(cb: (e: TransferEvent) => void): void
  /** Fired when a player transfer's drop reaches its target (before any tray bounce). */
  onLand(cb: (e: TransferEvent) => void): void
  /** Drop every queued and running animation (a new game is starting). */
  reset(): void
}

/** Optional visual extras, called only without reduced motion. */
export interface DropEffects {
  /** `disc` is dropping past (x, y) this frame. */
  trail(disc: string, x: number, y: number, colour: Colour): void
  /** A disc has just landed in the tray at (x, y). */
  sparkle(x: number, y: number, colour: Colour): void
}

export interface AnimatorOptions {
  reducedMotion: boolean
  effects?: DropEffects
  geo?: Geometry
}

export const DROP_MS = 180
export const REDUCED_DROP_MS = 90
/** Queue length above which drops get shorter to keep up. */
export const COMPRESS_ABOVE = 6
const MIN_COMPRESSION = 0.25
const BOUNCE_MS = 200
const BOUNCE_PX = 6
/** Ticks are cut into slices this long so long frames keep the event timing. */
const SLICE_MS = 8

/**
 * A drop from `from` to a target that may move (a turning slot), eased in like a fall.
 * `t` is elapsed milliseconds, clamped to [0, durationMs].
 */
export function planDrop(
  from: Point,
  to: () => Point,
  durationMs: number,
): (t: number) => Point {
  return (t) => {
    const u = durationMs > 0 ? Math.min(1, Math.max(0, t / durationMs)) : 1
    const target = to()
    if (u >= 1) return { x: target.x, y: target.y }
    const k = u * u
    return { x: from.x + (target.x - from.x) * k, y: from.y + (target.y - from.y) * k }
  }
}

/** Height of the tray bounce at fraction v of the bounce: two decaying hops, 0 at both ends. */
function bounceLift(v: number): number {
  return BOUNCE_PX * Math.abs(Math.sin(2 * Math.PI * v)) * (1 - v)
}

interface Pose extends Point {
  angle: number
}

interface Job {
  ev: TransferEvent
  duration: number
  elapsed: number
  path: (t: number) => Point
  angle: (u: number) => number
  bouncing: boolean
  bounceElapsed: number
}

type Entry = { kind: 'drop'; ev: TransferEvent } | { kind: 'computerTray'; disc: string }

export function createAnimator(
  state: () => GameState,
  discs: DiscLayer,
  opts: AnimatorOptions,
): Animator {
  const geo = opts.geo ?? BOARD
  const base = opts.reducedMotion ? REDUCED_DROP_MS : DROP_MS
  const fx = opts.reducedMotion ? undefined : opts.effects
  const queue: Entry[] = []
  const active: Job[] = []
  /** Discs the animator positioned last layout, to release the ones it lets go. */
  let held = new Set<string>()
  const trayCbs: ((disc: string) => void)[] = []
  const transferCbs: ((e: TransferEvent) => void)[] = []
  const landCbs: ((e: TransferEvent) => void)[] = []

  const playerTotal = (s: GameState): number =>
    Object.values(s.discs).filter((d) => d.owner === 'player').length

  const queuedDrops = (): TransferEvent[] =>
    queue.flatMap((e) => (e.kind === 'drop' ? [e.ev] : []))

  /** Where a disc waits while `ev` is queued: the place it leaves from. */
  const startPose = (ev: TransferEvent, chuteOffset: number): Pose => {
    const from = ev.from
    if (from.kind === 'chute') {
      return { ...chutePoint('player', from.chute, chuteOffset, geo), angle: 0 }
    }
    if (from.kind === 'slot') {
      const exit = exitAngle(from, ev.to)
      const d = geo.dials[from.dial]
      const slotBase = d.slots[from.slot] ?? 0
      return { ...polar(d.cx, d.cy, d.r - geo.slotDepthFromRim, exit), angle: exit - slotBase }
    }
    throw new Error(`a transfer cannot start in the tray (${ev.disc})`)
  }

  const exitAngle = (from: Extract<Location, { kind: 'slot' }>, to: Location): number => {
    if (to.kind === 'tray') return geo.trayExit
    if (to.kind !== 'slot') throw new Error('a transfer cannot end in a chute')
    const link = geo.links.find((l) => l.from === from.dial && l.to === to.dial)
    if (!link) throw new Error(`no link ${from.dial}>${to.dial}`)
    return link.exit
  }

  /** Where `ev` ends right now: its slot (turning with the dial) or its tray place. */
  const endPose = (ev: TransferEvent): Pose => {
    const s = state()
    const to = ev.to
    if (to.kind === 'slot') {
      return { ...slotPoint(s, 'player', to.dial, to.slot, geo), angle: s.rotation[to.dial] }
    }
    if (to.kind === 'tray') {
      const i = s.trays.player.indexOf(ev.disc)
      return { ...trayPoint(Math.max(0, i), playerTotal(s), geo), angle: 0 }
    }
    throw new Error('a transfer cannot end in a chute')
  }

  /**
   * Waiting poses for every queued disc, and the chute discs behind them. A chute
   * keeps a place for each disc that has not left yet, and slides up behind a disc
   * as it drops (so the queue never overlaps the disc that is leaving).
   */
  const waitingPoses = (): Map<string, Pose> => {
    const poses = new Map<string, Pose>()
    const shift: Record<ChuteId, number> = { left: 0, right: 0 }
    for (const job of active) {
      if (job.ev.from.kind !== 'chute') continue
      shift[job.ev.from.chute] += 1 - Math.min(1, job.elapsed / job.duration)
    }
    for (const ev of queuedDrops()) {
      if (poses.has(ev.disc) || active.some((j) => j.ev.disc === ev.disc)) continue
      const offset = ev.from.kind === 'chute' ? shift[ev.from.chute]++ : 0
      poses.set(ev.disc, startPose(ev, offset))
    }
    const s = state()
    for (const chute of ['left', 'right'] as const) {
      const k = shift[chute]
      if (k === 0) continue
      s.chutes.player[chute].forEach((id, i) => {
        if (!poses.has(id)) poses.set(id, { ...chutePoint('player', chute, i + k, geo), angle: 0 })
      })
    }
    return poses
  }

  /** The next pose a disc should reach after `job`: its next queued start, or its live end. */
  const targetOf = (job: Job): Pose => {
    const next = queuedDrops().find((e) => e.disc === job.ev.disc)
    return next ? startPose(next, 0) : endPose(job.ev)
  }

  const startJob = (ev: TransferEvent, waiting: Pose): void => {
    const pending = queue.length + 1
    const scale = pending > COMPRESS_ABOVE ? Math.max(MIN_COMPRESSION, COMPRESS_ABOVE / pending) : 1
    const duration = base * scale
    const job: Job = {
      ev,
      duration,
      elapsed: 0,
      path: planDrop(waiting, () => targetOf(job), duration),
      angle: (u) => lerpAngle(waiting.angle, targetOf(job).angle, u),
      bouncing: false,
      bounceElapsed: 0,
    }
    active.push(job)
    for (const cb of transferCbs) cb(ev)
  }

  const canStartNext = (disc: string): boolean => {
    if (active.some((j) => j.ev.disc === disc)) return false
    const last = active.filter((j) => !j.bouncing).at(-1)
    return !last || last.elapsed >= last.duration / 2
  }

  const startDue = (): void => {
    while (queue.length > 0) {
      const head = queue[0]!
      if (head.kind === 'computerTray') {
        queue.shift()
        for (const cb of trayCbs) cb(head.disc)
        continue
      }
      if (!canStartNext(head.ev.disc)) return
      const waiting = waitingPoses().get(head.ev.disc) ?? startPose(head.ev, 0)
      queue.shift()
      startJob(head.ev, waiting)
    }
  }

  const advance = (dt: number): void => {
    for (const job of [...active]) {
      if (!job.bouncing) {
        job.elapsed += dt
        if (job.elapsed < job.duration) continue
        for (const cb of landCbs) cb(job.ev)
        const landsInTray = job.ev.to.kind === 'tray'
        if (landsInTray) {
          const p = endPose(job.ev)
          fx?.sparkle(p.x, p.y, colourOf(job.ev.disc))
        }
        if (landsInTray && !opts.reducedMotion) {
          job.bouncing = true
          job.bounceElapsed = job.elapsed - job.duration
          if (job.bounceElapsed < BOUNCE_MS) continue
        }
      } else {
        job.bounceElapsed += dt
        if (job.bounceElapsed < BOUNCE_MS) continue
      }
      active.splice(active.indexOf(job), 1)
    }
  }

  const colourOf = (id: string): Colour => state().discs[id]?.colour ?? 'A'

  /** Position every player disc for this frame. */
  const layout = (): void => {
    const poses = waitingPoses()
    for (const job of active) {
      if (job.bouncing) {
        const p = endPose(job.ev)
        const lift = bounceLift(job.bounceElapsed / BOUNCE_MS)
        poses.set(job.ev.disc, { x: p.x, y: p.y - lift, angle: p.angle })
      } else {
        const p = job.path(job.elapsed)
        const u = Math.min(1, job.elapsed / job.duration)
        poses.set(job.ev.disc, { ...p, angle: job.angle(u * u) })
      }
    }
    // release first so sync puts let-go discs at their engine location; sync before
    // setAnimating so the layer knows every disc before the animator claims one
    for (const id of held) if (!poses.has(id)) discs.release(id)
    discs.sync(state())
    for (const [id, p] of poses) discs.setAnimating(id, p.x, p.y, p.angle)
    held = new Set(poses.keys())
  }

  return {
    push(events) {
      for (const e of events) {
        if (e.type !== 'transfer') continue
        if (e.side === 'player') queue.push({ kind: 'drop', ev: e })
        else if (e.to.kind === 'tray') queue.push({ kind: 'computerTray', disc: e.disc })
      }
      // claim the moved discs now, before any frame can show them at their new place
      layout()
    },
    tick(dtMs) {
      let left = Math.max(0, dtMs)
      do {
        const dt = Math.min(SLICE_MS, left)
        startDue()
        advance(dt)
        left -= dt
      } while (left > 0)
      layout()
      if (fx) {
        for (const job of active) {
          if (job.bouncing) continue
          const p = job.path(job.elapsed)
          fx.trail(job.ev.disc, p.x, p.y, colourOf(job.ev.disc))
        }
      }
    },
    get busy() {
      return queue.length > 0 || active.length > 0
    },
    onComputerTrayArrival(cb) {
      trayCbs.push(cb)
    },
    onTransfer(cb) {
      transferCbs.push(cb)
    },
    onLand(cb) {
      landCbs.push(cb)
    },
    reset() {
      queue.length = 0
      active.length = 0
      for (const id of held) discs.release(id)
      held = new Set()
    },
  }
}

/** Shortest-way interpolation between two angles in degrees. */
function lerpAngle(a: number, b: number, u: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180
  return a + d * u
}
