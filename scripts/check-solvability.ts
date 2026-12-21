/**
 * Finds by simulation which of the 120 Expert loading orders the player can
 * sort on this board, and the fewest turns any search run needed. Writes
 * src/ai/solvable.ts. Run with: npx tsx scripts/check-solvability.ts
 *
 * Each order is a solo puzzle: the player's side only, the player moves every
 * turn, and the lock rule is ignored (solvability ignores the opponent).
 * δ only shifts the computer face, so one seed is enough.
 */
import { writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort } from 'node:worker_threads'
import {
  BOARD,
  angDiff,
  applyRotation,
  cloneState,
  createGame,
  createRng,
  expectedNext,
  slotAngle,
  startTurn,
} from '../src/engine'
import type { DialId, GameState, Num, Rng } from '../src/engine'
import { ALIGN_WINDOW_DEG, score } from '../src/ai/evaluate'
import type { Move } from '../src/ai/moves'
import { observe, toSoloState } from '../src/ai/observation'
import { simulate } from '../src/ai/simulate'

/** Seed for the search RNG; the whole run is deterministic. */
const SEED = 9
/** Game seed for createGame; δ does not affect the player's solo puzzle. */
const GAME_SEED = 1
/**
 * Beam widths tried in turn; a wider beam runs only if the narrower one
 * failed. A beam keeps this many distinct positions per turn.
 */
const BEAM_WIDTHS: readonly number[] = [14, 28]
/** Turn cap for one beam search. */
const BEAM_MAX_TURNS = 120
/**
 * Extra searches (pass 2) for orders whose pass-1 result is above the median,
 * so one unlucky detour does not make an order look hard. `seed` replaces SEED.
 */
const EXTRA_RUNS: readonly { width: number; seed: number }[] = [
  { width: 20, seed: 10 },
  { width: 14, seed: 11 },
]
/** Worker threads; the result is the same for any count. */
const WORKERS = Math.max(1, availableParallelism() - 1)

/** Sweep end points, matching generateMoves' single sweeps. */
const SWEEP_STEP = 10
const SWEEP_MAX = 180

/** Shaping per downstream dial aligned to receive the next-needed disc. */
const READY_VALUE = 2
/** Shaping per wrong disc by dial: deeper parking frees the path upstream. */
const PARK_VALUE: Record<DialId, number> = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 0 }

const DIALS: readonly DialId[] = [1, 2, 3, 4, 5]
const OUT = new URL('../src/ai/solvable.ts', import.meta.url)

function permutations(xs: Num[]): Num[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
  )
}

function puzzle(order: Num[]): GameState {
  const s = createGame({
    level: 'expert',
    seed: GAME_SEED,
    playerOrder: order,
    computerOrder: [1, 2, 3, 4, 5],
  })
  return toSoloState(observe(s, 'player'))
}

const solved = (s: GameState): boolean =>
  s.status.kind === 'over' && s.status.winner === 'player'

/** Positions are identical when rotations (mod 360) and disc placement match. */
function key(s: GameState): string {
  const rot = DIALS.map((d) => ((s.rotation[d] % 360) + 360) % 360).join(',')
  const faces = DIALS.map((d) => s.faces.player[d].map((id) => id ?? '-').join(',')).join('|')
  return `${rot}/${faces}/${s.chutes.player.left.length}/${s.trays.player.length}`
}

const closeness = (a: number, b: number): number =>
  Math.max(0, 1 - angDiff(a, b) / ALIGN_WINDOW_DEG)

/** How close dial `to` has an empty slot to `entry`: 1 aligned, 0 far or full. */
function entryReady(s: GameState, to: DialId, entry: number): number {
  let best = 0
  s.faces.player[to].forEach((id, i) => {
    if (id === null) best = Math.max(best, closeness(slotAngle(s, 'player', to, i), entry))
  })
  return best
}

/**
 * `score` plus two small shaping terms for the solo search, where `score`
 * alone has plateaus:
 * - wrong discs earn a little for moving down into parking on dials 1-4, so
 *   a next-needed disc stuck behind them in the chute is freed;
 * - the next-needed disc earns a little for every downstream dial with an
 *   empty slot aligned to receive it, so aligning the receiving dial pays
 *   before the disc itself is turned to the exit.
 */
function searchValue(s: GameState): number {
  let shaping = 0
  const need = expectedNext(s, 'player', 'A')
  for (const dial of DIALS) {
    for (const id of s.faces.player[dial]) {
      if (id === null) continue
      if (s.discs[id]?.n !== need) {
        shaping += PARK_VALUE[dial]
        continue
      }
      for (const link of BOARD.links) {
        if (link.from === dial) shaping += READY_VALUE * entryReady(s, link.to, link.entry)
      }
    }
  }
  return score(s, 'player') + shaping
}

interface Option {
  move: Move
  value: number
  key: string
  won: boolean
}

/**
 * Every single-sweep move (both directions, 10°–180° per dial) that does not
 * lose, scored where the sweep passes its end point. Like simulateMoves, one
 * sweep per dial and direction serves all its moves, but states are scored in
 * place instead of cloned, and the winner is replayed with `advance`.
 * There-and-back moves are left out: with no lock rule they equal two sweeps.
 */
function expand(s: GameState, cache: Map<string, Option[]>): Option[] {
  const k = key(s)
  const hit = cache.get(k)
  if (hit) return hit
  const out: Option[] = []
  for (const dial of DIALS) {
    for (const sign of [1, -1]) {
      const sweep = cloneState(s)
      startTurn(sweep, dial)
      for (let a = SWEEP_STEP; a <= SWEEP_MAX; a += SWEEP_STEP) {
        applyRotation(sweep, sign * SWEEP_STEP)
        const move = { dial, path: [sign * a] }
        if (sweep.status.kind === 'over') {
          if (solved(sweep)) out.push({ move, value: Infinity, key: 'won', won: true })
          break // an out-of-order loss ends every longer sweep too
        }
        out.push({ move, value: searchValue(sweep), key: key(sweep), won: false })
      }
    }
  }
  cache.set(k, out)
  return out
}

/** The position after `m`, with the player to move again and nothing locked. */
function advance(s: GameState, m: Move): GameState {
  const next = simulate(s, 'player', m).state
  next.toMove = 'player'
  next.locked = null
  next.noProgressTurns = 0
  return next
}

/**
 * Beam search over distinct positions: each turn keeps the `width` best new
 * positions by searchValue plus a jitter below 1. Turns to win, or null.
 */
function beam(
  start: GameState,
  width: number,
  rng: Rng,
  cache: Map<string, Option[]>,
): number | null {
  let layer = [start]
  const seen = new Set([key(start)])
  for (let turn = 1; turn <= BEAM_MAX_TURNS && layer.length > 0; turn++) {
    const pool: { from: GameState; o: Option; v: number }[] = []
    for (const s of layer) {
      for (const o of expand(s, cache)) {
        if (o.won) return turn
        if (seen.has(o.key)) continue
        seen.add(o.key)
        pool.push({ from: s, o, v: o.value + rng.next() })
      }
    }
    pool.sort((a, b) => b.v - a.v)
    layer = pool.slice(0, width).map((p) => advance(p.from, p.o.move))
  }
  return null
}

/** One beam search job: which order, which widths in turn, which RNG seed. */
interface Job {
  index: number
  widths: readonly number[]
  seed: number
}

interface Outcome {
  index: number
  turns: number | null
  width: number | null
}

const ORDERS = permutations([1, 2, 3, 4, 5])

function runJob(job: Job): Outcome {
  const start = puzzle(ORDERS[job.index] as Num[])
  const rng = createRng(job.seed)
  const cache = new Map<string, Option[]>()
  for (const width of job.widths) {
    const turns = beam(start, width, rng, cache)
    if (turns !== null) return { index: job.index, turns, width }
  }
  return { index: job.index, turns: null, width: null }
}

/** Runs jobs on a pool of worker threads; results do not depend on scheduling. */
function runAll(jobs: readonly Job[], onDone: (o: Outcome) => void): Promise<void> {
  const queue = [...jobs]
  const size = Math.min(WORKERS, queue.length)
  return new Promise((resolve, reject) => {
    let running = size
    for (let w = 0; w < size; w++) {
      const worker = new Worker(new URL(import.meta.url))
      const feed = (): void => {
        const job = queue.shift()
        if (job) worker.postMessage(job)
        else {
          void worker.terminate()
          if (--running === 0) resolve()
        }
      }
      worker.on('message', (o: Outcome) => {
        onDone(o)
        feed()
      })
      worker.on('error', reject)
      feed()
    }
  })
}

const median = (xs: number[]): number => {
  const sorted = [...xs].sort((a, b) => a - b)
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0
}

/**
 * Pass 1 runs one search per order. Pass 2 runs EXTRA_RUNS more for every
 * order whose pass-1 result is above the median or missing (with order
 * arguments: for every listed order). Difficulty is the fewest turns found.
 *
 * With order arguments ("5,4,3,2,1 ..."), checks just those and writes
 * nothing; otherwise checks all 120 and writes src/ai/solvable.ts.
 */
async function main(): Promise<void> {
  const only = process.argv.slice(2)
  const keys = ORDERS.map((o) => o.join(','))
  const unknown = only.filter((k) => !keys.includes(k))
  if (unknown.length > 0) {
    console.error(`not a permutation of 1-5: ${unknown.join(' ')}`)
    process.exitCode = 1
    return
  }
  const indices = keys.flatMap((k, i) => (only.length === 0 || only.includes(k) ? [i] : []))
  const best = new Map<number, number>()
  const t0 = Date.now()
  const log = (pass: string, o: Outcome): void => {
    const prev = best.get(o.index)
    if (o.turns !== null && (prev === undefined || o.turns < prev)) best.set(o.index, o.turns)
    const secs = ((Date.now() - t0) / 1000).toFixed(0)
    const what = o.turns === null ? 'UNSOLVED' : `${o.turns} turns (beam ${o.width})`
    console.log(`${pass} [${o.index + 1}/120] ${keys[o.index]}: ${what}  ${secs}s`)
  }

  const first = new Map<number, number | null>()
  await runAll(
    indices.map((index) => ({ index, widths: BEAM_WIDTHS, seed: SEED * 1000 + index })),
    (o) => {
      first.set(o.index, o.turns)
      log('pass 1', o)
    },
  )
  const cut = median([...first.values()].filter((t): t is number => t !== null))
  const retry = indices.filter((i) => {
    const t = first.get(i)
    return only.length > 0 || t === null || t === undefined || t > cut
  })
  console.log(`\npass 1 median ${cut}; ${retry.length} orders get ${EXTRA_RUNS.length} extra runs`)
  await runAll(
    retry.flatMap((index) =>
      EXTRA_RUNS.map((r) => ({ index, widths: [r.width], seed: r.seed * 1000 + index })),
    ),
    (o) => log('pass 2', o),
  )

  const difficulty: Record<string, number> = {}
  const unsolvable: string[] = []
  for (const i of indices) {
    const t = best.get(i)
    if (t === undefined) unsolvable.push(keys[i] as string)
    else difficulty[keys[i] as string] = t
  }
  const turns = Object.values(difficulty)
  const solvedCount = turns.length
  const secs = ((Date.now() - t0) / 1000).toFixed(0)
  console.log(`\nsolved ${solvedCount}, unsolvable ${unsolvable.length}  (${secs}s)`)
  if (solvedCount > 0) {
    console.log(`difficulty ${Math.min(...turns)}-${Math.max(...turns)} turns`)
  }
  if (unsolvable.length > 0) console.log(`unsolvable: ${unsolvable.join(' ')}`)
  if (only.length > 0) return

  const extras = EXTRA_RUNS.map((r) => `width ${r.width} seed ${r.seed}`).join(', ')
  const body = [
    '// Generated by scripts/check-solvability.ts. Do not edit by hand.',
    `// Pass 1: beam width ${BEAM_WIDTHS.join(', then ')} (≤${BEAM_MAX_TURNS} turns), seed ${SEED}.`,
    `// Pass 2, for orders above the pass-1 median (${cut} turns): ${extras}.`,
    `// Solved ${solvedCount}, unsolvable ${unsolvable.length}.`,
    '',
    '/** Loading orders ("a,b,c,d,e", first disc to drop first) no search run could sort. */',
    `export const UNSOLVABLE_ORDERS: readonly string[] = ${JSON.stringify(unsolvable)}`,
    '',
    '/**',
    ' * Fewest player turns found across all successful search runs, per solved',
    ' * order. An upper bound, not an optimum: the search uses single-sweep moves',
    ' * only and ignores the lock rule.',
    ' */',
    'export const ORDER_DIFFICULTY: Readonly<Record<string, number>> = {',
    ...Object.entries(difficulty).map(([k, v]) => `  '${k}': ${v},`),
    '}',
    '',
  ].join('\n')
  writeFileSync(OUT, body)
  console.log(`wrote ${OUT.pathname}`)
}

if (isMainThread) {
  await main()
} else {
  parentPort?.on('message', (job: Job) => parentPort?.postMessage(runJob(job)))
}
