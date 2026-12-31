import { describe, expect, it } from 'vitest'
import { estimateTask, estimateText } from './estimate'
import { newDraft, type TaskDraft } from './tasks'
import { WHEEL_PRESETS } from './wheel'

const KINDS: TaskDraft['kind'][] = [
  'jigsaw', 'sliding', 'memory', 'typing', 'wait', 'hold', 'focus', 'tap', 'sequence', 'steady',
  'slots', 'wheel', 'blackjack', 'scratch', 'mines', 'rotate', 'lights', 'pig', 'maze',
]

/** A draft of `kind` with some of its settings changed. */
const draft = (kind: TaskDraft['kind'], over: object = {}) => ({ ...newDraft(kind), ...over }) as TaskDraft
const text = (kind: TaskDraft['kind'], over: object = {}) => estimateText(estimateTask(draft(kind, over)))
const detail = (kind: TaskDraft['kind'], over: object = {}) => estimateTask(draft(kind, over)).detail

describe('estimateText', () => {
  it('words an estimate by how firm it is', () => {
    expect(estimateText({ kind: 'exact', minMs: 300_000, maxMs: 300_000 })).toBe('5 min')
    expect(estimateText({ kind: 'least', minMs: 30_000, maxMs: 30_000 })).toBe('at least 30 sec')
    expect(estimateText({ kind: 'about', minMs: 375_000, maxMs: 375_000 })).toBe('about 6 min')
  })

  it('gives a spread when the settings are a range', () => {
    expect(estimateText({ kind: 'least', minMs: 30_000, maxMs: 60_000 })).toBe('at least 30–60 sec')
    expect(estimateText({ kind: 'about', minMs: 375_000, maxMs: 9_000_000 })).toBe('about 6 min to 2.5 h')
  })
})

describe('estimateTask', () => {
  it('gives every kind of task a time', () => {
    for (const kind of KINDS) {
      const e = estimateTask(newDraft(kind))
      expect(e.minMs, kind).toBeGreaterThanOrEqual(0)
      expect(e.maxMs, kind).toBeGreaterThanOrEqual(e.minMs)
      expect(Number.isFinite(e.maxMs), kind).toBe(true)
    }
  })

  it('is the same each time it is asked', () => {
    for (const kind of KINDS) expect(estimateTask(newDraft(kind)), kind).toEqual(estimateTask(newDraft(kind)))
  })

  it('takes a wait as the time it is set to', () => {
    expect(text('wait')).toBe('5 min')
    expect(text('wait', { random: true, minAmount: 5, maxAmount: 90 })).toBe('5 min to 1.5 h')
    expect(text('wait', { minAmount: 2, maxAmount: 2, unit: 'hours' })).toBe('2 h')
  })

  it('takes a timer that a slip sets back as the least it can be', () => {
    expect(text('hold')).toBe('at least 30 sec')
    expect(text('focus', { minAmount: 5, maxAmount: 5 })).toBe('at least 5 min')
    expect(text('tap', { random: true, minAmount: 30, maxAmount: 60 })).toBe('at least 30–60 sec')
  })

  it('counts a sequence as a run with no mistakes', () => {
    // Lengths 3 to 8 at 0.6 s a flash: six sequences, 33 tiles shown and tapped back.
    expect(estimateTask(draft('sequence'))).toEqual({ kind: 'least', minMs: 52_500, maxMs: 52_500 })
    const slow = estimateTask(draft('sequence', { flashSpeed: 'slow' }))
    expect(slow.minMs).toBe(52_500 + 33 * 400)
    // A range in either length gives a spread.
    const spread = estimateTask(
      draft('sequence', { minStartLength: 2, maxStartLength: 4, minTargetLength: 6, maxTargetLength: 12 }),
    )
    expect(spread.minMs).toBeLessThan(spread.maxMs)
  })

  it('takes longer for a bigger puzzle', () => {
    const grows = (kind: TaskDraft['kind'], small: object, big: object) =>
      expect(estimateTask(draft(kind, big)).minMs, kind).toBeGreaterThan(
        estimateTask(draft(kind, small)).minMs,
      )
    grows('jigsaw', { minPieces: 30, maxPieces: 30 }, { minPieces: 100, maxPieces: 100 })
    grows('jigsaw', { rotate: false }, { rotate: true })
    grows('sliding', { minSize: 3, maxSize: 3 }, { minSize: 4, maxSize: 4 })
    grows('memory', { minPairs: 4, maxPairs: 4 }, { minPairs: 10, maxPairs: 10 })
    grows('memory', { mismatchSpeed: 'quick' }, { mismatchSpeed: 'verySlow' })
    grows('memory', { guessDelay: false }, { guessDelay: true })
    grows('typing', { line: 'short' }, { line: 'a much longer line to type out' })
    grows('typing', { line: 'line', minReps: 5, maxReps: 5 }, { line: 'line', minReps: 9, maxReps: 9 })
    grows('steady', { difficulty: 'easy' }, { difficulty: 'hard' })
    grows('rotate', { minSize: 4, maxSize: 4 }, { minSize: 8, maxSize: 8 })
    grows('lights', { minPresses: 3, maxPresses: 3 }, { minPresses: 9, maxPresses: 9 })
    grows('maze', { minSize: 8, maxSize: 8 }, { minSize: 12, maxSize: 12 })
    grows('maze', { minKeys: 0, maxKeys: 0 }, { minKeys: 3, maxKeys: 3 })
    grows('maze', { forget: false }, { forget: true })
  })

  it('gives a spread when a setting is a range', () => {
    expect(text('jigsaw', { random: true, minPieces: 100, maxPieces: 1000 })).toBe('about 17 min to 6.4 h')
    expect(text('sliding', { random: true, minSize: 4, maxSize: 6 })).toBe('about 7–19 min')
    expect(text('steady', { random: true })).toBe('about 20–60 sec')
  })

  it('holds lights out to the presses a board can be scrambled by', () => {
    // A 3 × 4 board is scrambled by six presses at most, whatever is asked for.
    const six = estimateTask(draft('lights', { minSize: 3, maxSize: 3, minPresses: 6, maxPresses: 6 }))
    const many = estimateTask(draft('lights', { minSize: 3, maxSize: 3, minPresses: 40, maxPresses: 40 }))
    expect(many).toEqual(six)
  })

  it('says what the time of a task of chance is made of', () => {
    expect(text('slots')).toBe('about 6 min')
    expect(detail('slots')).toBe('125 spins on average · jackpot 1 in 125 a spin')
    expect(text('slots', { minFaces: 5, maxFaces: 10, minJackpots: 1, maxJackpots: 3 })).toBe(
      'about 6 min to 2.5 h',
    )
    expect(detail('slots', { minFaces: 5, maxFaces: 10, minJackpots: 1, maxJackpots: 3 })).toBe(
      '125–3,000 spins on average · jackpot 1 in 125 to 1 in 1,000 a spin',
    )
    expect(text('blackjack')).toBe('about 2 min')
    expect(detail('blackjack')).toBe('11 hands on average · sound play wins 43%')
    expect(text('blackjack', { minWins: 5, maxWins: 10, onLoss: 'lose-win' })).toBe('about 5–20 min')
    expect(detail('blackjack', { minWins: 5, maxWins: 10, onLoss: 'lose-win' })).toBe(
      '30–120 hands on average · sound play wins 43%',
    )
    expect(text('scratch')).toBe('about 71 sec')
    expect(detail('scratch')).toBe('9 tickets on average · 1 in 3 wins')
    expect(detail('scratch', { minWins: 1, maxWins: 1, oneIn: 1 })).toBe('1 ticket · every ticket wins')
    expect(detail('mines')).toMatch(/^\d+ boards? on average · careful play clears \d+%$/)
    expect(text('pig')).toBe('about 2 min')
    expect(detail('pig')).toBe('2 rounds on average · the best play wins 50%')
    expect(detail('pig', { minRounds: 2, maxRounds: 5, turns: 6, difficulty: 'hard' })).toBe(
      '6–15 rounds on average · the best play wins 34%',
    )
  })

  it('adds the spins to the wait of a wheel, and the unlucky run when there is one', () => {
    const row = { ...WHEEL_PRESETS.standard.rows()[0], subtract: false, multiplier: 1, spinAgain: false }
    // Nothing left to chance: three spins of ten minutes each.
    const sure = { segments: [{ ...row, amount: 10, unit: 'minutes', copies: 4 }], minSpins: 3, maxSpins: 3 }
    expect(text('wheel', sure)).toBe('about 30 min')
    expect(detail('wheel', sure)).toBe('3 spins')
    expect(text('wheel')).toMatch(/^about \d+ min$/)
    expect(detail('wheel')).toMatch(/^3\.\d spins on average · 1 run in 20 reaches \d+ min$/)
    // A wheel that most often gives no wait still takes the time of its spin.
    const lucky = {
      segments: [{ ...row, amount: 0, copies: 9 }, { ...row, amount: 5, unit: 'minutes', copies: 1 }],
      minSpins: 1,
      maxSpins: 1,
    }
    expect(text('wheel', lucky)).toBe('about 7 sec')
    expect(detail('wheel', lucky)).toBe('1 spin · 1 run in 20 reaches 5 min')
  })

  it('stays finite on settings a share code could bring in', () => {
    const wild: TaskDraft[] = [
      draft('jigsaw', { minPieces: -5, maxPieces: 1e9 }),
      draft('sliding', { minSize: 0, maxSize: 0 }),
      draft('memory', { minPairs: -1, maxPairs: -1, mismatchSpeed: 'never' }),
      draft('sequence', { minStartLength: 1e9, maxStartLength: -3, flashSpeed: 'warp' }),
      draft('steady', { difficulty: 'cruel' }),
      draft('hold', { minAmount: -4, maxAmount: NaN, unit: 'years' }),
      draft('rotate', { minSize: 400, maxSize: -1 }),
      draft('lights', { minSize: 400, maxSize: 400, minPresses: 9e9, maxPresses: 9e9 }),
      draft('maze', { minSize: 400, maxSize: 400, minKeys: 60, maxKeys: 60 }),
    ]
    for (const d of wild) {
      const e = estimateTask(d)
      expect(Number.isFinite(e.minMs), d.kind).toBe(true)
      expect(Number.isFinite(e.maxMs), d.kind).toBe(true)
      expect(e.minMs, d.kind).toBeGreaterThanOrEqual(0)
    }
  })
})
