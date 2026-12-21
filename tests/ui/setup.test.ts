// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRng } from '../../src/engine'
import type { Num } from '../../src/engine'

// The generated table has no unsolvable orders, so the blocking path never shows in
// play. Exercise it with a made-up table, as tests/ai/loading.mocked.test.ts does.
vi.mock('../../src/ai/solvable', () => ({
  UNSOLVABLE_ORDERS: ['1,2,3,4,5', '2,1,3,4,5', '1,3,2,4,5'],
  ORDER_DIFFICULTY: {},
}))

const { createSetupScreen } = await import('../../src/ui/screens')

afterEach(() => {
  document.body.innerHTML = ''
})

function mount(order: Num[]) {
  const onStart = vi.fn()
  const setup = createSetupScreen({ initialOrder: order, rng: createRng(3), onStart, onBack: vi.fn() })
  document.body.append(setup.el)
  const start = setup.el.querySelector<HTMLButtonElement>('[data-action="start"]')!
  const message = setup.el.querySelector<HTMLElement>('[data-role="blocked"]')!
  return { setup, start, message, onStart }
}

describe('Expert setup screen', () => {
  it('blocks an unsolvable order and suggests the nearest allowed one', () => {
    const { start, message, onStart } = mount([1, 2, 3, 4, 5])
    expect(start.disabled).toBe(true)
    expect(message.hidden).toBe(false)
    expect(message.textContent).toContain("This order can't be sorted on this board. Try:")
    expect(message.textContent).toContain('1 2 3 5 4')
    start.click()
    expect(onStart).not.toHaveBeenCalled()
  })

  it('takes the suggestion when it is clicked, and then allows the start', () => {
    const { setup, start, message, onStart } = mount([2, 1, 3, 4, 5])
    setup.el.querySelector<HTMLButtonElement>('[data-action="suggest"]')!.click()
    expect(setup.order).toEqual([2, 1, 3, 5, 4])
    expect(start.disabled).toBe(false)
    expect(message.hidden).toBe(true)
    start.click()
    expect(onStart).toHaveBeenCalledWith([2, 1, 3, 5, 4])
  })

  it('allows a solvable order, and shuffles to a new permutation', () => {
    const { setup, start } = mount([5, 4, 3, 2, 1])
    expect(start.disabled).toBe(false)
    setup.el.querySelector<HTMLButtonElement>('[data-action="shuffle"]')!.click()
    expect([...setup.order].sort()).toEqual([1, 2, 3, 4, 5])
    expect(setup.el.querySelectorAll('[data-disc]')).toHaveLength(5)
  })

  it('moves a disc with the keyboard', () => {
    const { setup } = mount([5, 4, 3, 2, 1])
    const first = setup.el.querySelector<HTMLElement>('[data-disc="5"]')!
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(setup.order).toEqual([4, 5, 3, 2, 1])
  })
})
