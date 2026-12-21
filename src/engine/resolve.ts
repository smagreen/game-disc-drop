import { angDiff } from './angles'
import { BOARD } from './geometry'
import type { Geometry, LinkKey } from './geometry'
import { slotAngle } from './state'
import type { GameState, Location } from './state'
import type { ChuteId, DialId, Side } from './types'

export interface TransferEvent {
  type: 'transfer'
  step: number
  side: Side
  disc: string
  from: Location
  to: Location
}

type Step =
  | { kind: 'tray' }
  | { kind: 'link'; key: LinkKey }
  | { kind: 'chute'; chute: ChuteId }

/** Downstream-first. This order is part of the contract. */
const ORDER: readonly Step[] = [
  { kind: 'tray' },
  { kind: 'link', key: '4>5' },
  { kind: 'link', key: '3>5' },
  { kind: 'link', key: '3>4' },
  { kind: 'link', key: '2>4' },
  { kind: 'link', key: '2>3' },
  { kind: 'link', key: '1>2' },
  { kind: 'chute', chute: 'left' },
  { kind: 'chute', chute: 'right' },
]

interface Candidate {
  slot: number
  diff: number
}

/** Slots of a dial within tolerance of `angle` (inclusive), closest first. */
function aligned(
  s: GameState,
  geo: Geometry,
  side: Side,
  dial: DialId,
  angle: number,
  want: (slot: number) => boolean,
): Candidate[] {
  const out: Candidate[] = []
  const count = geo.dials[dial].slots.length
  for (let slot = 0; slot < count; slot++) {
    if (!want(slot)) continue
    const diff = angDiff(slotAngle(s, side, dial, slot, geo), angle)
    if (diff <= geo.tolerance) out.push({ slot, diff })
  }
  return out.sort((a, b) => a.diff - b.diff || a.slot - b.slot)
}

/**
 * Resolve every allowed transfer, mutating `s`. Whole passes repeat until one
 * moves nothing. Each disc moves at most once per call. `step` is the current
 * `s.stepCounter` (the sweep increments it, not this function).
 */
export function resolveTransfers(s: GameState, geo: Geometry = BOARD): TransferEvent[] {
  const events: TransferEvent[] = []
  const moved = new Set<string>()
  const other: Side = s.toMove === 'player' ? 'computer' : 'player'
  const sides: Side[] = [s.toMove, other]

  const record = (side: Side, disc: string, from: Location, to: Location): void => {
    moved.add(disc)
    events.push({ type: 'transfer', step: s.stepCounter, side, disc, from, to })
  }

  const slotSource = (side: Side, dial: DialId, exit: number): Candidate[] =>
    aligned(s, geo, side, dial, exit, (slot) => {
      const id = s.faces[side][dial][slot]
      return id != null && !moved.has(id)
    })

  const fillSlot = (
    side: Side,
    dial: DialId,
    entry: number,
  ): number | undefined =>
    aligned(s, geo, side, dial, entry, (slot) => s.faces[side][dial][slot] == null)[0]?.slot

  const doStep = (side: Side, step: Step): boolean => {
    if (step.kind === 'tray') {
      const src = slotSource(side, 5, geo.trayExit)[0]
      if (!src) return false
      const face = s.faces[side][5]
      const disc = face[src.slot] as string
      face[src.slot] = null
      s.trays[side].push(disc)
      record(
        side,
        disc,
        { kind: 'slot', side, dial: 5, slot: src.slot },
        { kind: 'tray', side },
      )
      return true
    }
    if (step.kind === 'link') {
      const link = geo.links.find((l) => l.key === step.key)
      if (!link) return false
      // try each aligned source, closest to exit first
      for (const src of slotSource(side, link.from, link.exit)) {
        const target = fillSlot(side, link.to, link.entry)
        if (target === undefined) return false
        const from = s.faces[side][link.from]
        const disc = from[src.slot] as string
        from[src.slot] = null
        s.faces[side][link.to][target] = disc
        record(
          side,
          disc,
          { kind: 'slot', side, dial: link.from, slot: src.slot },
          { kind: 'slot', side, dial: link.to, slot: target },
        )
        return true
      }
      return false
    }
    const chute = s.chutes[side][step.chute]
    const head = chute[0]
    if (head === undefined || moved.has(head)) return false
    const target = fillSlot(side, 1, geo.chuteEntry[side][step.chute])
    if (target === undefined) return false
    chute.shift()
    s.faces[side][1][target] = head
    record(
      side,
      head,
      { kind: 'chute', side, chute: step.chute },
      { kind: 'slot', side, dial: 1, slot: target },
    )
    return true
  }

  let any = true
  while (any) {
    any = false
    for (const side of sides) {
      for (const step of ORDER) {
        if (doStep(side, step)) any = true
      }
    }
  }
  return events
}
