import {
  newDraft,
  newFlowId,
  penaltyLabel,
  type FlowChild,
  type FlowItem,
  type HideMode,
  type TaskDraft,
} from '../lib/tasks'
import { mazeSummary } from '../lib/maze'
import { minesLayout, minesSummary } from '../lib/mines'
import { clampTurns, pigSummary, pigTarget } from '../lib/pig'
import { scratchSummary } from '../lib/scratch'
import { clampGoal, draftRules, slotsSummary } from '../lib/slots'
import { wedgeCount } from '../lib/wheel'

/**
 * Pure flow-design model helpers shared by the FlowBuilder UI: task-kind labels,
 * the factory functions for new flow items, and the read-only summary strings.
 * No React here — just data shaping over the `tasks.ts` draft types.
 */

export type TaskKind = TaskDraft['kind']

export const KIND_LABEL: Record<TaskKind, string> = {
  jigsaw: '🧩 Puzzle',
  sliding: '🔢 Sliding',
  memory: '🃏 Memory',
  typing: '⌨ Typing',
  wait: '⏱ Wait',
  hold: '✊ Hold',
  focus: '🧘 Hold still',
  tap: '👆 Tap',
  sequence: '🧠 Sequence',
  steady: '✋ Steady hand',
  slots: '🎰 Slot machine',
  wheel: '🎡 Wheel of fortune',
  blackjack: '♠ Blackjack',
  scratch: '🎫 Scratch card',
  mines: '💣 Minesweeper',
  rotate: '🔄 Rotate tiles',
  lights: '💡 Lights out',
  pig: '🎲 Pig',
  maze: '🌫️ Fog maze',
}

export const newTaskChild = (kind: TaskKind): FlowChild => ({
  id: newFlowId(),
  type: 'task',
  task: newDraft(kind),
})
export const newPoolChild = (): FlowChild => ({
  id: newFlowId(),
  type: 'pool',
  tasks: [{ id: newFlowId(), task: newDraft('jigsaw') }],
})
export const newLoop = (): FlowItem => ({
  id: newFlowId(),
  type: 'loop',
  random: false,
  minRepeat: 2,
  maxRepeat: 2,
  children: [newTaskChild('jigsaw')],
})

/** A short summary of a draft for the click-to-edit row. */
export function summarize(d: TaskDraft): string {
  const rng = (mn: number, mx: number, unit: string) =>
    mn === mx ? `${mn} ${unit}` : `${mn}–${mx} ${unit}`
  switch (d.kind) {
    case 'jigsaw':
      return rng(d.minPieces, d.maxPieces, 'pieces') + (d.rotate ? ' · rotate' : '')
    case 'sliding':
      return rng(d.minSize, d.maxSize, 'tiles/side')
    case 'memory':
      return rng(d.minPairs, d.maxPairs, 'pairs')
    case 'typing': {
      const linePreview = d.line.length > 24 ? d.line.slice(0, 24) + '…' : d.line || '(no line set)'
      return `"${linePreview}" × ${rng(d.minReps, d.maxReps, 'reps')}`
    }
    case 'wait':
      return rng(d.minAmount, d.maxAmount, d.unit)
    case 'hold':
      return (
        rng(d.minAmount, d.maxAmount, d.unit) +
        (d.punishment.mode === 'penalty' ? ` · −${penaltyLabel(d.punishment)} on fail` : '')
      )
    case 'focus':
      return (
        rng(d.minAmount, d.maxAmount, d.unit) +
        (d.punishment.mode === 'penalty' ? ` · −${penaltyLabel(d.punishment)} on fail` : '')
      )
    case 'tap':
      return (
        rng(d.minAmount, d.maxAmount, d.unit) +
        (d.punishment.mode === 'penalty' ? ` · −${penaltyLabel(d.punishment)} on fail` : '')
      )
    case 'sequence': {
      const s = d.minStartLength === d.maxStartLength ? `${d.minStartLength}` : `${d.minStartLength}–${d.maxStartLength}`
      const t = d.minTargetLength === d.maxTargetLength ? `${d.minTargetLength}` : `${d.minTargetLength}–${d.maxTargetLength}`
      return `${d.imageCount} tiles · ${s}→${t} steps`
    }
    case 'steady':
      return d.random ? 'random difficulty' : d.difficulty
    case 'slots': {
      // The goal as it will be played: a wheel takes only so high a goal.
      const rules = draftRules(d)
      const lo = clampGoal(Math.min(d.minGoal, d.maxGoal), rules)
      const hi = clampGoal(Math.max(d.minGoal, d.maxGoal), rules)
      return `${rng(lo, hi, hi === 1 ? 'point' : 'points')} · ${slotsSummary(rules)}`
    }
    case 'wheel': {
      const parts = [
        rng(d.minSpins, d.maxSpins, d.maxSpins === 1 ? 'spin' : 'spins'),
        `${wedgeCount(d.segments)} wedges`,
      ]
      if (d.blind) parts.push('blind')
      if (d.cap.enabled) parts.push(`max ${d.cap.amount} ${d.cap.unit}`)
      return parts.join(' · ')
    }
    case 'blackjack': {
      const parts = [
        rng(d.minWins, d.maxWins, d.maxWins === 1 ? 'win' : 'wins'),
        `${d.decks} ${d.decks === 1 ? 'deck' : 'decks'}`,
      ]
      if (d.onLoss === 'lose-win') parts.push('a loss costs a win')
      return parts.join(' · ')
    }
    case 'scratch':
      return scratchSummary(rng(d.minWins, d.maxWins, d.maxWins === 1 ? 'win' : 'wins'), d)
    case 'mines':
      return minesSummary(rng(d.minBoards, d.maxBoards, d.maxBoards === 1 ? 'board' : 'boards'), {
        ...minesLayout(d.size, d.density),
        lives: d.lives,
      })
    case 'rotate':
      return rng(d.minSize, d.maxSize, 'tiles/side')
    case 'lights':
      return (
        rng(d.minSize, d.maxSize, 'tiles/side') +
        ' · ' +
        rng(d.minPresses, d.maxPresses, d.maxPresses === 1 ? 'press' : 'presses')
      )
    case 'pig':
      return pigSummary(rng(d.minRounds, d.maxRounds, d.maxRounds === 1 ? 'round' : 'rounds'), {
        target: pigTarget(d.turns, d.difficulty),
        turns: clampTurns(d.turns),
      })
    case 'maze':
      return mazeSummary(
        d.minSize === d.maxSize ? `${d.minSize}` : `${d.minSize}–${d.maxSize}`,
        d.maxKeys > 0 ? rng(d.minKeys, d.maxKeys, d.maxKeys === 1 ? 'key' : 'keys') : null,
        d.forget,
      )
  }
}

export const HIDE_MODE_LABEL: Record<HideMode, string> = {
  'show': 'Show everything',
  'hide-random': 'Hide random values',
  'hide-all': 'Hide all details',
}
