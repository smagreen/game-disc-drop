import type { Num, Rng } from '../engine'
import { ORDER_DIFFICULTY, UNSOLVABLE_ORDERS } from './solvable'

const NUMS: readonly Num[] = [1, 2, 3, 4, 5]

/** The share of allowed orders, hardest first, that the computer picks from. */
export const HARD_FRACTION = 0.25

/** The table key for an order: "a,b,c,d,e", first disc to drop first. */
export const orderKey = (order: readonly Num[]): string => order.join(',')

function permutations(xs: readonly Num[]): Num[][] {
  if (xs.length <= 1) return [[...xs]]
  return xs.flatMap((x, i) =>
    permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]),
  )
}

const ALL_ORDERS: readonly (readonly Num[])[] = permutations(NUMS)

/** All 120 loading orders, in lexicographic order. */
export function allOrders(): Num[][] {
  return ALL_ORDERS.map((o) => [...o])
}

const isPermutation = (order: readonly Num[]): boolean =>
  order.length === NUMS.length && NUMS.every((n) => order.includes(n))

/** A permutation of 1–5 that the solvability check could sort. */
export function isAllowedOrder(order: readonly Num[]): boolean {
  return isPermutation(order) && !UNSOLVABLE_ORDERS.includes(orderKey(order))
}

/** Allowed orders, hardest first; ties in lexicographic order. */
const HARDEST_FIRST: readonly (readonly Num[])[] = ALL_ORDERS.filter(isAllowedOrder)
  .map((o) => ({ o, turns: ORDER_DIFFICULTY[orderKey(o)] ?? 0 }))
  .sort((a, b) => b.turns - a.turns)
  .map(({ o }) => o)

/** The computer's loading order for the player's discs: one of the hardest quarter. */
export function chooseHardOrder(rng: Rng): Num[] {
  const count = Math.max(1, Math.ceil(HARDEST_FIRST.length * HARD_FRACTION))
  return [...rng.pick(HARDEST_FIRST.slice(0, count))]
}

/** Fewest pairwise swaps turning `a` into `b`: 5 minus the cycles of the mapping. */
function swapDistance(a: readonly Num[], b: readonly Num[]): number {
  const seen = new Set<number>()
  let cycles = 0
  for (let i = 0; i < a.length; i++) {
    if (seen.has(i)) continue
    cycles++
    for (let j = i; !seen.has(j); j = b.indexOf(a[j] as Num)) seen.add(j)
  }
  return a.length - cycles
}

/**
 * For the setup screen: `order` itself if allowed, otherwise the allowed
 * order the fewest swaps away (ties: the lexicographically first).
 */
export function suggestAlternative(order: Num[]): Num[] {
  if (!isPermutation(order)) throw new Error('order must be a permutation of 1-5')
  if (isAllowedOrder(order)) return order
  let best: readonly Num[] | null = null
  let bestDistance = Infinity
  for (const o of ALL_ORDERS) {
    if (!isAllowedOrder(o)) continue
    const d = swapDistance(order, o)
    if (d < bestDistance) {
      best = o
      bestDistance = d
    }
  }
  if (!best) throw new Error('no allowed loading order')
  return [...best]
}
