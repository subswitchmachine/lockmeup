import { describe, expect, it } from 'vitest'
import type { TaskSpec } from '../lib/tasks'
import { presetRules, slotRules } from '../lib/slots'
import { resultTally, specSummary } from './sessionLogModel'

describe('specSummary', () => {
  it('renders jigsaw piece count', () => {
    const spec: TaskSpec = { kind: 'jigsaw', imageId: 'x', pieces: 50 }
    expect(specSummary(spec)).toBe('50 pieces')
  })

  it('renders the sliding grid as N×N', () => {
    expect(specSummary({ kind: 'sliding', imageId: 'x', size: 4 })).toBe('4×4')
  })

  it('renders memory tile count', () => {
    expect(specSummary({ kind: 'memory', imageIds: ['a', 'b', 'c'], mismatchMs: 800 })).toBe(
      '3 tiles',
    )
  })

  it('renders typing reps and a fixed penalty', () => {
    expect(
      specSummary({
        kind: 'typing',
        line: 'hi',
        reps: 5,
        random: false,
        minPenaltyReps: 2,
        maxPenaltyReps: 2,
        slideMs: null,
      }),
    ).toBe('5 reps · +2 reps on mistake')
  })

  it('renders typing reps with a ranged penalty', () => {
    expect(
      specSummary({
        kind: 'typing',
        line: 'hi',
        reps: 5,
        random: false,
        minPenaltyReps: 1,
        maxPenaltyReps: 3,
        slideMs: null,
      }),
    ).toBe('5 reps · +1–3 reps on mistake')
  })

  it('renders sequence tiles + step range', () => {
    expect(
      specSummary({
        kind: 'sequence',
        imageIds: ['a', 'b', 'c', 'd'],
        startLength: 3,
        targetLength: 8,
        flashMs: 600,
        punishment: { mode: 'reset' },
      }),
    ).toBe('4 tiles · 3→8 steps')
  })

  it('renders wait as a formatted duration', () => {
    expect(
      specSummary({ kind: 'wait', durationMs: 90_000, random: false, slideMs: null }),
    ).toBe('1m 30s')
  })

  it('renders hold with duration + speed + size', () => {
    expect(
      specSummary({
        kind: 'hold',
        durationMs: 30_000,
        random: false,
        punishment: { mode: 'reset' },
        speed: 'medium',
        size: 'large',
        slideMs: null,
      }),
    ).toBe('0m 30s · medium speed · large target')
  })

  it('renders focus with sensitivity and the active requirements', () => {
    expect(
      specSummary({
        kind: 'focus',
        durationMs: 60_000,
        random: false,
        punishment: { mode: 'reset' },
        sensitivity: 'strict',
        requireFace: true,
        requireTabFocus: false,
        showCamera: false,
        slideMs: null,
      }),
    ).toBe('1m 0s · strict · face required')
  })

  it('omits inactive focus requirements', () => {
    const out = specSummary({
      kind: 'focus',
      durationMs: 60_000,
      random: false,
      punishment: { mode: 'reset' },
      sensitivity: 'relaxed',
      requireFace: false,
      requireTabFocus: false,
      showCamera: false,
      slideMs: null,
    })
    expect(out).toBe('1m 0s · relaxed')
  })

  it('renders tap with duration and interval', () => {
    expect(
      specSummary({
        kind: 'tap',
        durationMs: 60_000,
        random: false,
        punishment: { mode: 'reset' },
        intervalMs: 7_000,
        windowMs: 5_000,
        slideMs: null,
      }),
    ).toBe('1m 0s · every 0m 7s')
  })

  it('renders steady as its difficulty', () => {
    expect(
      specSummary({
        kind: 'steady',
        difficulty: 'hard',
        random: false,
        punishment: { mode: 'reset' },
        slideMs: null,
      }),
    ).toBe('hard')
  })

  it('renders slots as the goal, the wheel, the keys and the skulls', () => {
    const spec: TaskSpec = {
      kind: 'slots',
      imageIds: ['a'],
      goal: 1200,
      rules: presetRules('cruel', true),
      random: false,
    }
    expect(specSummary(spec)).toBe('1,200 points · cruel wheel · sticky keys · three skulls take all')
    expect(specSummary({ ...spec, goal: 1, rules: presetRules('kind', false) })).toBe('1 point · kind wheel')
    const own = slotRules({ cherry: 6, bell: 0, star: 0, diamond: 0, seven: 1, key: 0, skull: 1 }, true, false)
    expect(specSummary({ ...spec, rules: own })).toBe('1,200 points · custom wheel of 8 · sticky keys')
  })

  it('renders slots from before the point goal as jackpots and faces', () => {
    const spec: TaskSpec = { kind: 'slots', imageIds: ['a', 'b'], faces: 8, jackpots: 3, random: false }
    expect(specSummary(spec)).toBe('3 jackpots · 8 faces')
    expect(specSummary({ ...spec, jackpots: 1 })).toBe('1 jackpot · 8 faces')
  })

  it('renders a scratch card as wins, odds, marks and the coin', () => {
    const spec: TaskSpec = {
      kind: 'scratch',
      imageIds: ['a'],
      wins: 3,
      random: false,
      oneIn: 5,
      marks: 2,
      speed: 'none',
      coin: 'large',
    }
    expect(specSummary(spec)).toBe('3 wins · 1 in 5 · 2 marks')
    expect(specSummary({ ...spec, coin: 'medium' })).toBe('3 wins · 1 in 5 · 2 marks · medium coin')
    expect(specSummary({ ...spec, wins: 1, marks: 1, speed: 'steady' })).toBe(
      '1 win · 1 in 5 · 1 mark · steady coin',
    )
  })

  it('renders minesweeper as boards, size, mines and the hits survived', () => {
    const spec: TaskSpec = {
      kind: 'mines',
      imageIds: ['a'],
      boards: 2,
      random: false,
      cols: 10,
      rows: 14,
      mines: 22,
      lives: 0,
    }
    expect(specSummary(spec)).toBe('2 boards · 10×14 · 22 mines')
    expect(specSummary({ ...spec, boards: 1, lives: 1 })).toBe('1 board · 10×14 · 22 mines · survives 1 hit')
  })

  it('renders rotate the tiles as its tiles per side', () => {
    expect(specSummary({ kind: 'rotate', imageId: 'a', size: 5, assist: true })).toBe('5 tiles/side')
  })

  it('renders lights out as its tiles per side and its presses', () => {
    const spec: TaskSpec = { kind: 'lights', imageId: 'a', size: 4, presses: 6, random: false }
    expect(specSummary(spec)).toBe('4 tiles/side · 6 presses')
    expect(specSummary({ ...spec, presses: 1 })).toBe('4 tiles/side · 1 press')
  })

  it('renders pig as its rounds and what a round asks for', () => {
    const spec: TaskSpec = { kind: 'pig', imageIds: ['a'], rounds: 3, random: false, target: 53, turns: 5 }
    expect(specSummary(spec)).toBe('3 rounds · 53 points in 5 turns')
    expect(specSummary({ ...spec, rounds: 1 })).toBe('1 round · 53 points in 5 turns')
  })

  it('renders a fog maze as its cells per side, its keys and its fog', () => {
    const spec: TaskSpec = {
      kind: 'maze',
      imageId: 'a',
      size: 8,
      seed: 1,
      keys: 0,
      random: false,
      forget: false,
    }
    expect(specSummary(spec)).toBe('8 cells/side')
    expect(specSummary({ ...spec, keys: 1 })).toBe('8 cells/side · 1 key')
    expect(specSummary({ ...spec, keys: 3, forget: true })).toBe('8 cells/side · 3 keys · fog closes in')
  })

  it('renders blackjack as wins, decks and what a loss costs', () => {
    const spec: TaskSpec = { kind: 'blackjack', imageIds: ['a'], wins: 3, random: false, decks: 6, onLoss: 'none' }
    expect(specSummary(spec)).toBe('3 wins · 6 decks')
    expect(specSummary({ ...spec, wins: 1, decks: 1, onLoss: 'lose-win' })).toBe(
      '1 win · 1 deck · a loss costs a win',
    )
  })

  it('renders a wheel as its landings and the wait they came to', () => {
    const spec: TaskSpec = {
      kind: 'wheel',
      segments: [
        { addMs: 600_000, multiplier: 1, spinAgain: false, mystery: false },
        { addMs: 0, multiplier: 2, spinAgain: true, mystery: true },
        { addMs: -300_000, multiplier: 1, spinAgain: false, mystery: false },
      ],
      landed: [1, 0, 0, 2],
      spins: 3,
      random: false,
      capMs: null,
      slideMs: null,
    }
    expect(specSummary(spec)).toBe('×2 ↻, +10m, +10m, −5m · 30m wait')
    expect(specSummary({ ...spec, capMs: 1_200_000 })).toBe(
      '×2 ↻, +10m, +10m, −5m · 20m wait (capped)',
    )
  })
})

describe('resultTally', () => {
  it('is the error count for an ordinary task', () => {
    expect(resultTally({ kind: 'memory', durationMs: 1000, errors: 4 })).toBe('4')
  })

  it('is the spin count for a slot machine', () => {
    expect(resultTally({ kind: 'slots', durationMs: 1000, errors: 0, spins: 1243 })).toBe(
      '1,243 spins',
    )
    expect(resultTally({ kind: 'slots', durationMs: 1000, errors: 0, spins: 1 })).toBe('1 spin')
  })

  it('is the ticket count for a scratch card', () => {
    expect(resultTally({ kind: 'scratch', durationMs: 1000, errors: 0, tickets: 1240 })).toBe(
      '1,240 tickets',
    )
    expect(resultTally({ kind: 'scratch', durationMs: 1000, errors: 0, tickets: 1 })).toBe('1 ticket')
  })

  it('is the round count for pig', () => {
    expect(resultTally({ kind: 'pig', durationMs: 1000, errors: 0, rounds: 12 })).toBe('12 rounds')
    expect(resultTally({ kind: 'pig', durationMs: 1000, errors: 0, rounds: 1 })).toBe('1 round')
  })

  it('is the mines hit for minesweeper', () => {
    expect(resultTally({ kind: 'mines', durationMs: 1000, errors: 3 })).toBe('3')
  })

  it('is the hand count for blackjack', () => {
    expect(resultTally({ kind: 'blackjack', durationMs: 1000, errors: 0, hands: 1240 })).toBe(
      '1,240 hands',
    )
    expect(resultTally({ kind: 'blackjack', durationMs: 1000, errors: 0, hands: 1 })).toBe('1 hand')
  })

  it('is the spin count for a wheel of fortune', () => {
    expect(resultTally({ kind: 'wheel', durationMs: 1000, errors: 0, spins: 4 })).toBe('4 spins')
  })
})
