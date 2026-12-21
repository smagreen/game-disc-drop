import { describe, expect, it } from 'vitest'
import { createRng } from '../../src/engine'
import type { Num } from '../../src/engine'
import {
  allOrders,
  chooseHardOrder,
  isAllowedOrder,
  orderKey,
  suggestAlternative,
} from '../../src/ai/loading'
import { ORDER_DIFFICULTY, UNSOLVABLE_ORDERS } from '../../src/ai/solvable'

const isPermutation = (o: Num[]): boolean =>
  o.length === 5 && [1, 2, 3, 4, 5].every((n) => o.includes(n as Num))

const swapsBetween = (a: Num[], b: Num[]): number => {
  // Minimum swaps = 5 - number of cycles of the permutation mapping a -> b.
  const pos = new Map(b.map((n, i) => [n, i]))
  const seen = new Array<boolean>(5).fill(false)
  let cycles = 0
  for (let i = 0; i < 5; i++) {
    if (seen[i]) continue
    cycles++
    for (let j = i; !seen[j]; j = pos.get(a[j] as Num) as number) seen[j] = true
  }
  return 5 - cycles
}

describe('solvability table', () => {
  it('covers all 120 orders: each is either unsolvable or has a difficulty', () => {
    const keys = allOrders().map(orderKey)
    expect(new Set(keys).size).toBe(120)
    for (const k of keys) {
      const unsolvable = UNSOLVABLE_ORDERS.includes(k)
      expect(unsolvable !== k in ORDER_DIFFICULTY).toBe(true)
    }
    for (const turns of Object.values(ORDER_DIFFICULTY)) expect(turns).toBeGreaterThan(0)
  })
})

describe('isAllowedOrder', () => {
  it('accepts allowed permutations', () => {
    for (const o of allOrders()) {
      expect(isAllowedOrder(o)).toBe(!UNSOLVABLE_ORDERS.includes(orderKey(o)))
    }
  })

  it('rejects non-permutations', () => {
    expect(isAllowedOrder([1, 2, 3, 4] as Num[])).toBe(false)
    expect(isAllowedOrder([1, 2, 3, 4, 4] as Num[])).toBe(false)
    expect(isAllowedOrder([1, 2, 3, 4, 5, 1] as Num[])).toBe(false)
    expect(isAllowedOrder([1, 2, 3, 4, 6] as unknown as Num[])).toBe(false)
  })

  it('rejects every order in UNSOLVABLE_ORDERS', () => {
    for (const k of UNSOLVABLE_ORDERS) {
      expect(isAllowedOrder(k.split(',').map(Number) as Num[])).toBe(false)
    }
  })
})

describe('chooseHardOrder', () => {
  it('always returns an allowed permutation from the hardest quarter', () => {
    const allowed = allOrders().filter(isAllowedOrder)
    const turns = allowed.map((o) => ORDER_DIFFICULTY[orderKey(o)] as number).sort((a, b) => b - a)
    const cutoff = turns[Math.ceil(allowed.length / 4) - 1] as number
    for (let seed = 0; seed < 200; seed++) {
      const o = chooseHardOrder(createRng(seed))
      expect(isPermutation(o)).toBe(true)
      expect(isAllowedOrder(o)).toBe(true)
      expect(ORDER_DIFFICULTY[orderKey(o)]).toBeGreaterThanOrEqual(cutoff)
    }
  })

  it('gives the same order for the same seed', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(chooseHardOrder(createRng(seed))).toEqual(chooseHardOrder(createRng(seed)))
    }
  })
})

describe('suggestAlternative', () => {
  it('returns the input unchanged when it is already allowed', () => {
    for (const o of allOrders().filter(isAllowedOrder)) {
      expect(suggestAlternative([...o])).toEqual(o)
    }
  })

  it('returns an allowed order with the fewest swaps from every order', () => {
    const allowed = allOrders().filter(isAllowedOrder)
    for (const o of allOrders()) {
      const alt = suggestAlternative(o)
      expect(isAllowedOrder(alt)).toBe(true)
      const fewest = Math.min(...allowed.map((a) => swapsBetween(o, a)))
      expect(swapsBetween(o, alt)).toBe(fewest)
    }
  })

  it('swap distance is computed correctly', () => {
    expect(swapsBetween([1, 2, 3, 4, 5], [1, 2, 3, 4, 5])).toBe(0)
    expect(swapsBetween([2, 1, 3, 4, 5], [1, 2, 3, 4, 5])).toBe(1)
    expect(swapsBetween([5, 4, 3, 2, 1], [1, 2, 3, 4, 5])).toBe(2)
    expect(swapsBetween([2, 3, 4, 5, 1], [1, 2, 3, 4, 5])).toBe(4)
  })
})
