import { mazeSummary } from '../lib/maze'
import { minesSummary } from '../lib/mines'
import { pigSummary } from '../lib/pig'
import { scratchSummary } from '../lib/scratch'
import { slotsSummary } from '../lib/slots'
import type { TaskResult, TaskSpec } from '../lib/tasks'
import { formatRemaining, formatShort } from '../lib/time'
import { historyText, tallySpins, wheelCapped, wheelWaitMs } from '../lib/wheel'

/**
 * Pure formatting helpers shared by the SessionLog UI. Kept separate from the
 * component so they can be unit-tested without React.
 */

export const KIND_LABEL: Record<TaskResult['kind'], string> = {
  jigsaw: 'Puzzle',
  sliding: 'Sliding puzzle',
  memory: 'Memory',
  typing: 'Typing',
  wait: 'Wait',
  hold: 'Hold still',
  focus: 'Focus',
  sequence: 'Sequence',
  tap: 'Tap',
  steady: 'Steady hand',
  slots: 'Slot machine',
  wheel: 'Wheel of fortune',
  blackjack: 'Blackjack',
  scratch: 'Scratch card',
  mines: 'Minesweeper',
  rotate: 'Rotate tiles',
  lights: 'Lights out',
  pig: 'Pig',
  maze: 'Fog maze',
}

export function specSummary(spec: TaskSpec): string {
  switch (spec.kind) {
    case 'jigsaw':
      return `${spec.pieces} pieces${spec.rotate ? ' · rotate' : ''}`
    case 'sliding':
      return `${spec.size}×${spec.size}`
    case 'memory':
      return `${spec.imageIds.length} tiles`
    case 'typing': {
      const pen =
        spec.minPenaltyReps === spec.maxPenaltyReps
          ? `${spec.minPenaltyReps}`
          : `${spec.minPenaltyReps}–${spec.maxPenaltyReps}`
      return `${spec.reps} reps · +${pen} reps on mistake`
    }
    case 'sequence':
      return `${spec.imageIds.length} tiles · ${spec.startLength}→${spec.targetLength} steps`
    case 'wait':
      return formatRemaining(spec.durationMs)
    case 'hold':
      return `${formatRemaining(spec.durationMs)} · ${spec.speed} speed · ${spec.size} target`
    case 'focus': {
      const extras = [
        spec.requireFace && 'face required',
        spec.requireTabFocus && 'tab focus required',
      ].filter(Boolean)
      return [formatRemaining(spec.durationMs), spec.sensitivity, ...extras].join(' · ')
    }
    case 'tap':
      return `${formatRemaining(spec.durationMs)} · every ${formatRemaining(spec.intervalMs)}`
    case 'steady':
      return spec.difficulty
    case 'slots':
      // A log from before the point goal holds the first machine's settings.
      if (!('rules' in spec)) {
        return `${spec.jackpots} ${spec.jackpots === 1 ? 'jackpot' : 'jackpots'} · ${spec.faces} faces`
      }
      return `${spec.goal.toLocaleString('en-US')} ${spec.goal === 1 ? 'point' : 'points'} · ${slotsSummary(spec.rules)}`
    case 'wheel': {
      // The landings, then what they came to. The spin count is the tally.
      const tally = tallySpins(spec.segments, spec.landed, spec.spins)
      const wait = formatShort(wheelWaitMs(tally, spec.capMs))
      const capped = wheelCapped(tally, spec.capMs) ? ' (capped)' : ''
      return `${historyText(spec.segments, spec.landed)} · ${wait} wait${capped}`
    }
    case 'blackjack': {
      const parts = [
        `${spec.wins} ${spec.wins === 1 ? 'win' : 'wins'}`,
        `${spec.decks} ${spec.decks === 1 ? 'deck' : 'decks'}`,
      ]
      if (spec.onLoss === 'lose-win') parts.push('a loss costs a win')
      return parts.join(' · ')
    }
    case 'scratch':
      return scratchSummary(`${spec.wins} ${spec.wins === 1 ? 'win' : 'wins'}`, spec)
    case 'mines':
      return minesSummary(`${spec.boards} ${spec.boards === 1 ? 'board' : 'boards'}`, spec)
    case 'rotate':
      return `${spec.size} tiles/side`
    case 'lights':
      return `${spec.size} tiles/side · ${spec.presses} ${spec.presses === 1 ? 'press' : 'presses'}`
    case 'pig':
      return pigSummary(`${spec.rounds} ${spec.rounds === 1 ? 'round' : 'rounds'}`, spec)
    case 'maze':
      return mazeSummary(
        `${spec.size}`,
        spec.keys > 0 ? `${spec.keys} ${spec.keys === 1 ? 'key' : 'keys'}` : null,
        spec.forget,
      )
  }
}

const counted = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

/**
 * The log's last column for a result: its error count, or for a task with no
 * mistakes to make what it took instead: the spins of a slot machine or wheel
 * of fortune, the hands of a game of blackjack, the tickets of a scratch card,
 * the rounds of a game of pig.
 */
export function resultTally(result: TaskResult): string {
  if (result.hands !== undefined) return counted(result.hands, 'hand', 'hands')
  if (result.tickets !== undefined) return counted(result.tickets, 'ticket', 'tickets')
  if (result.rounds !== undefined) return counted(result.rounds, 'round', 'rounds')
  if (result.spins === undefined) return String(result.errors)
  return counted(result.spins, 'spin', 'spins')
}
