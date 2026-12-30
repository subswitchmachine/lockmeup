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
      return `${spec.jackpots} ${spec.jackpots === 1 ? 'jackpot' : 'jackpots'} · ${spec.faces} faces`
    case 'wheel': {
      // The landings, then what they came to. The spin count is the tally.
      const tally = tallySpins(spec.segments, spec.landed, spec.spins)
      const wait = formatShort(wheelWaitMs(tally, spec.capMs))
      const capped = wheelCapped(tally, spec.capMs) ? ' (capped)' : ''
      return `${historyText(spec.segments, spec.landed)} · ${wait} wait${capped}`
    }
  }
}

/**
 * The log's last column for a result: its error count, or for a slot machine
 * or wheel of fortune (which have no mistakes to make) the number of spins.
 */
export function resultTally(result: TaskResult): string {
  if (result.spins === undefined) return String(result.errors)
  return `${result.spins.toLocaleString('en-US')} ${result.spins === 1 ? 'spin' : 'spins'}`
}
