import { describe, expect, it, vi } from 'vitest'
import type { Num } from '../../src/engine'

// The generated table may have no unsolvable orders; exercise the logic with a made-up one.
vi.mock('../../src/ai/solvable', () => ({
  UNSOLVABLE_ORDERS: ['1,2,3,4,5', '2,1,3,4,5', '1,3,2,4,5'],
  ORDER_DIFFICULTY: {},
}))

const { isAllowedOrder, suggestAlternative } = await import('../../src/ai/loading')

describe('suggestAlternative with unsolvable orders', () => {
  it('picks the lexicographically first allowed order at the fewest swaps', () => {
    // 1,2,3,5,4 is the lexicographically first order one swap from 1,2,3,4,5.
    // One swap from 2,1,3,4,5, the first is 1,2,3,4,5 (banned), then 2,1,3,5,4.
    expect(suggestAlternative([1, 2, 3, 4, 5])).toEqual([1, 2, 3, 5, 4])
    expect(suggestAlternative([2, 1, 3, 4, 5])).toEqual([2, 1, 3, 5, 4])
  })

  it('rejects the banned orders and non-permutations', () => {
    expect(isAllowedOrder([1, 3, 2, 4, 5])).toBe(false)
    expect(() => suggestAlternative([1, 1, 2, 3, 4] as Num[])).toThrow()
  })
})
