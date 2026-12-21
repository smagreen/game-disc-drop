import { describe, expect, it } from 'vitest'
import type { Status } from '../../src/engine'
import { endText } from '../../src/ui/text'

describe('endText', () => {
  it('your disc out of order: you lose', () => {
    const s: Status = { kind: 'over', winner: 'computer', reason: { type: 'outOfOrder', side: 'player', disc: 'pA3', expected: 2 } }
    expect(endText(s, 'player')).toEqual({ title: 'You lose', detail: 'Your 3 dropped before your 2' })
  })

  it("the computer's disc out of order: you win", () => {
    const s: Status = { kind: 'over', winner: 'player', reason: { type: 'outOfOrder', side: 'computer', disc: 'cA4', expected: 3 } }
    expect(endText(s, 'player')).toEqual({ title: 'You win', detail: "The computer's 4 dropped before its 3" })
  })

  it('all home, either way', () => {
    expect(endText({ kind: 'over', winner: 'player', reason: { type: 'allHome', side: 'player' } }, 'player')).toEqual({
      title: 'You win',
      detail: 'All your discs are home',
    })
    expect(endText({ kind: 'over', winner: 'computer', reason: { type: 'allHome', side: 'computer' } }, 'player')).toEqual({
      title: 'You lose',
      detail: 'The computer got all its discs home',
    })
  })

  it('no progress: a draw', () => {
    expect(endText({ kind: 'over', winner: null, reason: { type: 'noProgress' } }, 'player')).toEqual({
      title: 'Draw',
      detail: 'Draw: no progress for 30 turns',
    })
  })

  it('names the colour on the Normal level', () => {
    const cyan: Status = { kind: 'over', winner: 'computer', reason: { type: 'outOfOrder', side: 'player', disc: 'pA3', expected: 2 } }
    expect(endText(cyan, 'player', 'normal').detail).toBe('Your cyan 3 dropped before your cyan 2')
    const magenta: Status = { kind: 'over', winner: 'player', reason: { type: 'outOfOrder', side: 'computer', disc: 'cB4', expected: 3 } }
    expect(endText(magenta, 'player', 'normal').detail).toBe("The computer's magenta 4 dropped before its magenta 3")
  })

  it('is empty while the game is still on', () => {
    expect(endText({ kind: 'playing' }, 'player')).toEqual({ title: '', detail: '' })
  })
})
