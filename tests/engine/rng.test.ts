import { describe, expect, it } from 'vitest';
import { createRng } from '../../src/engine/rng';

describe('createRng', () => {
  it('same seed gives same sequence', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 10; i++) expect(a.next()).toBe(b.next());
  });

  it('next() in [0,1)', () => {
    const r = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('int(-20, 20) stays in range and hits both ends over 10k draws', () => {
    const r = createRng(7);
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 10000; i++) {
      const v = r.int(-20, 20);
      expect(Number.isInteger(v)).toBe(true);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBe(-20);
    expect(max).toBe(20);
  });

  it('shuffle returns a permutation and does not mutate input', () => {
    const r = createRng(3);
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const copy = [...input];
    const out = r.shuffle(input);
    expect(input).toEqual(copy);
    expect(out).not.toBe(input);
    expect([...out].sort((x, y) => x - y)).toEqual(copy);
  });

  it('pick returns an element of the array', () => {
    const r = createRng(5);
    const xs = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 50; i++) expect(xs).toContain(r.pick(xs));
  });
});
