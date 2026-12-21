// Player-facing wording for game results, turns and levels.
import { DRAW_AFTER_TURNS } from '../engine'
import type { Colour, Level, Side, Status } from '../engine'

export const COLOUR_NAMES: Readonly<Record<Colour, string>> = { A: 'cyan', B: 'magenta' }

export const LEVELS: readonly { level: Level; name: string; description: string }[] = [
  { level: 'beginner', name: 'Beginner', description: '5 discs in one chute, loaded 1 to 5.' },
  { level: 'normal', name: 'Normal', description: '10 discs: cyan in the left chute, magenta in the right.' },
  { level: 'expert', name: 'Expert', description: "5 discs, and each of you loads the other's chute." },
]

export const levelName = (level: Level): string => LEVELS.find((l) => l.level === level)?.name ?? level

/** Disc ids are owner initial, colour, number: "pA3". */
function parseDisc(id: string): { colour: Colour; n: string } {
  const colour: Colour = id[1] === 'B' ? 'B' : 'A'
  return { colour, n: id.slice(2) }
}

/** The end screen's heading and reason, from `you`'s point of view. */
export function endText(status: Status, you: Side, level: Level = 'beginner'): { title: string; detail: string } {
  if (status.kind !== 'over') return { title: '', detail: '' }
  const r = status.reason
  if (r.type === 'noProgress') {
    return { title: 'Draw', detail: `Draw: no progress for ${DRAW_AFTER_TURNS} turns` }
  }
  const mine = r.side === you
  if (r.type === 'allHome') {
    return mine
      ? { title: 'You win', detail: 'All your discs are home' }
      : { title: 'You lose', detail: 'The computer got all its discs home' }
  }
  const { colour, n } = parseDisc(r.disc)
  const c = level === 'normal' ? `${COLOUR_NAMES[colour]} ` : ''
  return mine
    ? { title: 'You lose', detail: `Your ${c}${n} dropped before your ${c}${r.expected}` }
    : { title: 'You win', detail: `The computer's ${c}${n} dropped before its ${c}${r.expected}` }
}

export type TurnShown = 'you' | 'computer' | 'thinking' | 'over'

export function turnText(t: TurnShown): string {
  switch (t) {
    case 'you':
      return 'Your turn'
    case 'computer':
      return "Computer's turn"
    case 'thinking':
      return 'Computer is thinking…'
    case 'over':
      return 'Game over'
  }
}

export function countdownText(turnsLeft: number): string {
  return `Draw in ${turnsLeft} ${turnsLeft === 1 ? 'turn' : 'turns'}`
}
