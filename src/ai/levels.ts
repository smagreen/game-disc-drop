import type { DialId, GameState, Level, Rng, Side } from '../engine'
import { score } from './evaluate'
import { generateMoves } from './moves'
import type { Move } from './moves'
import { observe, toSoloState } from './observation'
import type { Observation } from './observation'
import { simulateMoves } from './simulate'

export const DEFAULT_BUDGET_MS = 400
/** Expert looks deeper at this many of its best one-move candidates. */
export const EXPERT_CANDIDATES = 6
/** Opponent replies sampled per dial when Expert looks ahead. */
export const EXPERT_REPLIES_PER_DIAL = 3
/** Expert's follow-up moves are single sweeps in multiples of this many degrees. */
export const EXPERT_FOLLOW_UP_STEP_DEG = 30

interface Scored {
  move: Move
  state: GameState
  value: number
}

const otherSide = (side: Side): Side => (side === 'player' ? 'computer' : 'player')

const now = (): number => performance.now()

function lostFor(s: GameState, side: Side): boolean {
  return s.status.kind === 'over' && s.status.winner !== null && s.status.winner !== side
}

/**
 * True when the move was counted as a turn. A there-and-back move with no
 * transfer leaves the same side to move: a no-op that must never be chosen.
 */
function counted(s: GameState, side: Side): boolean {
  return s.status.kind === 'over' || s.toMove !== side
}

/** Every counted move for `side` from `s`, with its one-move score. */
function oneMoveOptions(s: GameState, side: Side, moves: readonly Move[]): Scored[] {
  return simulateMoves(s, side, moves)
    .filter((r) => counted(r.state, side))
    .map((r) => ({ ...r, value: score(r.state, side) }))
}

function best(options: Scored[], rng: Rng): Scored {
  const top = Math.max(...options.map((c) => c.value))
  return rng.pick(options.filter((c) => c.value === top))
}

/**
 * Beginner: on each turn, with this chance it plays Normal's greedy one-move pick
 * (among safe moves), otherwise a random safe move. A purely random Beginner never
 * scored (0 of 30 headless games), so the computer's tray stayed empty. At 0.7 it
 * scores in every game against a greedy opponent but still loses to it.
 */
export const BEGINNER_GREEDY_CHANCE = 0.7

function chooseBeginner(o: Observation, rng: Rng): Move {
  const moves = generateMoves(o)
  const safe = oneMoveOptions(toSoloState(o), o.me, moves).filter(
    (c) => !lostFor(c.state, o.me),
  )
  if (safe.length === 0) return rng.pick(moves)
  return rng.next() < BEGINNER_GREEDY_CHANCE ? best(safe, rng).move : rng.pick(safe).move
}

function chooseNormal(o: Observation, rng: Rng): Move {
  const moves = generateMoves(o)
  const options = oneMoveOptions(toSoloState(o), o.me, moves)
  return options.length > 0 ? best(options, rng).move : rng.pick(moves)
}

/** A few sampled sweeps on every dial the replying side may turn. */
function sampleReplies(after: GameState, replier: Side, rng: Rng): Move[] {
  const byDial = new Map<DialId, Move[]>()
  for (const m of generateMoves(observe(after, replier))) {
    const list = byDial.get(m.dial) ?? []
    list.push(m)
    byDial.set(m.dial, list)
  }
  const out: Move[] = []
  for (const list of byDial.values()) {
    out.push(...rng.shuffle(list).slice(0, EXPERT_REPLIES_PER_DIAL))
  }
  return out
}

const isFollowUp = (m: Move): boolean =>
  m.path.length === 1 && Math.abs(m.path[0] ?? 0) % EXPERT_FOLLOW_UP_STEP_DEG === 0

/** My best one-move score from `s` over the reduced follow-up set. */
function bestFollowUp(s: GameState, me: Side): number {
  if (s.status.kind === 'over') return score(s, me)
  const moves = generateMoves(observe(s, me)).filter(isFollowUp)
  const options = oneMoveOptions(s, me, moves)
  return options.length > 0 ? Math.max(...options.map((c) => c.value)) : score(s, me)
}

/**
 * Expected value of a candidate: the average, over sampled opponent replies
 * in the solo state, of my best follow-up. Null if the deadline passed first.
 */
function expectedValue(c: Scored, me: Side, rng: Rng, deadline: number): number | null {
  if (c.state.status.kind === 'over') return c.value
  const other = otherSide(me)
  const replies = simulateMoves(c.state, other, sampleReplies(c.state, other, rng))
  let total = 0
  let n = 0
  for (const { state } of replies) {
    if (now() >= deadline) return null
    if (!counted(state, other)) continue
    total += bestFollowUp(state, me)
    n++
  }
  return n > 0 ? total / n : c.value
}

/**
 * One-move options under the deadline: dials are ranked in random order, one
 * dial's moves at a time (so a sweep is still shared), until time runs out.
 * Ranking continues past the deadline only until some option is found.
 */
function rankedOneMoveOptions(
  s: GameState,
  side: Side,
  moves: readonly Move[],
  rng: Rng,
  deadline: number,
): Scored[] {
  const byDial = new Map<DialId, Move[]>()
  for (const m of moves) {
    const list = byDial.get(m.dial) ?? []
    list.push(m)
    byDial.set(m.dial, list)
  }
  const options: Scored[] = []
  for (const group of rng.shuffle([...byDial.values()])) {
    if (options.length > 0 && now() >= deadline) break
    options.push(...oneMoveOptions(s, side, group))
  }
  return options
}

/**
 * Anytime search: one-move candidates are ranked, then evaluated best-first,
 * all under the budget; when it runs out the best fully evaluated one wins (or
 * the best one-move candidate ranked so far).
 */
function chooseExpert(o: Observation, rng: Rng, budgetMs: number): Move {
  const deadline = now() + budgetMs
  const moves = generateMoves(o)
  const options = rankedOneMoveOptions(toSoloState(o), o.me, moves, rng, deadline)
  if (options.length === 0) return rng.pick(moves)

  const ranked = rng
    .shuffle(options)
    .sort((a, b) => b.value - a.value)
    .slice(0, EXPERT_CANDIDATES)
  let bestMove = (ranked[0] as Scored).move
  let bestValue = -Infinity
  for (const c of ranked) {
    if (now() >= deadline) break
    const v = expectedValue(c, o.me, rng, deadline)
    if (v === null) break
    if (v > bestValue) {
      bestValue = v
      bestMove = c.move
    }
  }
  return bestMove
}

/**
 * Picks a move from the observation alone. Works only on the solo state built
 * from `o` and its clones; it never sees the real game state.
 */
export function chooseMove(
  o: Observation,
  level: Level,
  rng: Rng,
  budgetMs: number = DEFAULT_BUDGET_MS,
): Move {
  switch (level) {
    case 'beginner':
      return chooseBeginner(o, rng)
    case 'normal':
      return chooseNormal(o, rng)
    case 'expert':
      return chooseExpert(o, rng, budgetMs)
  }
}
