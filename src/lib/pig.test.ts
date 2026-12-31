import { describe, expect, it } from 'vitest'
import {
  PIG_DIFFICULTIES,
  PIG_MAX_ROUNDS,
  PIG_TURN_OPTIONS,
  PIG_WIN_SHARE,
  applyBank,
  applyRoll,
  clampRounds,
  clampTurns,
  describePig,
  newRound,
  pigDifficulty,
  pigEstimate,
  pigSummary,
  pigTarget,
  readRound,
  rollDie,
  roundOutcome,
  winChance,
  type PigRound,
} from './pig'
import { seeded } from './random'

/** A round of 20 points in 3 turns, played through the given dice ('b' banks). */
const play = (moves: (number | 'b')[], target = 20, turns = 3): PigRound =>
  moves.reduce<PigRound>(
    (round, m) => (m === 'b' ? applyBank(round, target, turns) : applyRoll(round, m, target, turns)),
    newRound(),
  )

describe('values of unknown origin', () => {
  it('reads an unknown difficulty as normal', () => {
    expect(pigDifficulty('brutal')).toBe('brutal')
    expect(pigDifficulty('impossible')).toBe('normal')
    expect(pigDifficulty(undefined)).toBe('normal')
    expect(pigDifficulty(3)).toBe('normal')
  })

  it('holds the turns and the rounds to their ranges', () => {
    expect(PIG_TURN_OPTIONS).toEqual([3, 4, 5, 6, 7, 8, 9, 10])
    expect(clampTurns(6)).toBe(6)
    expect(clampTurns(6.9)).toBe(6)
    expect(clampTurns(0)).toBe(3)
    expect(clampTurns(99)).toBe(10)
    expect(clampTurns(NaN)).toBe(5)
    expect(clampRounds(0)).toBe(1)
    expect(clampRounds(7)).toBe(7)
    expect(clampRounds(9999)).toBe(PIG_MAX_ROUNDS)
    expect(clampRounds(NaN)).toBe(1)
  })
})

describe('rollDie', () => {
  it('rolls 1 to 6, whatever the generator gives', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.5)).toBe(4)
    expect(rollDie(() => 0.9999)).toBe(6)
    expect(rollDie(() => 1)).toBe(6)
    const rand = seeded(3)
    const seen = new Set<number>()
    for (let i = 0; i < 300; i++) seen.add(rollDie(rand))
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6])
  })
})

describe('a round', () => {
  it('starts with nothing scored and no die showing', () => {
    expect(newRound()).toEqual({ score: 0, pot: 0, used: 0, last: 0 })
    expect(roundOutcome(newRound(), 20, 3)).toBeNull()
  })

  it('puts a roll of 2 to 6 in the pot', () => {
    expect(play([4])).toEqual({ score: 0, pot: 4, used: 0, last: 4 })
    expect(play([4, 6, 2])).toEqual({ score: 0, pot: 12, used: 0, last: 2 })
  })

  it('empties the pot and ends the turn on a 1', () => {
    expect(play([4, 6, 1])).toEqual({ score: 0, pot: 0, used: 1, last: 1 })
    // What was banked before is kept.
    expect(play([5, 'b', 6, 1])).toEqual({ score: 5, pot: 0, used: 2, last: 1 })
  })

  it('banks the pot and ends the turn', () => {
    expect(play([4, 6, 'b'])).toEqual({ score: 10, pot: 0, used: 1, last: 0 })
  })

  it('has nothing to bank with an empty pot', () => {
    const fresh = newRound()
    expect(applyBank(fresh, 20, 3)).toBe(fresh)
    const bust = play([4, 1])
    expect(applyBank(bust, 20, 3)).toBe(bust)
  })

  it('is won once the score and the pot together reach the target', () => {
    expect(roundOutcome(play([6, 6, 'b', 6]), 20, 3)).toBeNull()
    expect(roundOutcome(play([6, 6, 'b', 6, 2]), 20, 3)).toBe('win')
    expect(roundOutcome(play([6, 6, 6, 6]), 20, 3)).toBe('win')
  })

  it('is lost when the turns run out first', () => {
    expect(roundOutcome(play([1, 1]), 20, 3)).toBeNull()
    expect(roundOutcome(play([1, 1, 1]), 20, 3)).toBe('loss')
    expect(roundOutcome(play([5, 'b', 5, 'b', 5, 'b']), 20, 3)).toBe('loss')
  })

  it('is left alone once it is over', () => {
    const won = play([6, 6, 6, 6])
    expect(applyRoll(won, 1, 20, 3)).toBe(won)
    expect(applyBank(won, 20, 3)).toBe(won)
    const lost = play([1, 1, 1])
    expect(applyRoll(lost, 6, 20, 3)).toBe(lost)
  })
})

describe('readRound', () => {
  it('reads a saved round', () => {
    expect(readRound({ score: 12, pot: 5, used: 1, last: 5, extra: true })).toEqual({
      score: 12,
      pot: 5,
      used: 1,
      last: 5,
    })
  })

  it('refuses anything that is not a round', () => {
    expect(readRound(null)).toBeNull()
    expect(readRound('round')).toBeNull()
    expect(readRound({ score: 12, pot: 5, used: 1 })).toBeNull()
    expect(readRound({ score: -1, pot: 5, used: 1, last: 5 })).toBeNull()
    expect(readRound({ score: 1.5, pot: 5, used: 1, last: 5 })).toBeNull()
    expect(readRound({ score: 1, pot: 5, used: 1, last: 7 })).toBeNull()
    expect(readRound({ score: 1, pot: '5', used: 1, last: 5 })).toBeNull()
  })
})

describe('winChance', () => {
  /** The same odds the slow way: every choice tried, straight from the rules. */
  const slow = (target: number, turns: number) => {
    const memo = new Map<string, number>()
    const go = (t: number, s: number, k: number): number => {
      if (s + k >= target) return 1
      if (t === 0) return 0
      const key = `${t}:${s}:${k}`
      const known = memo.get(key)
      if (known !== undefined) return known
      let roll = go(t - 1, s, 0) / 6
      for (let d = 2; d <= 6; d++) roll += go(t, s, k + d) / 6
      const best = k > 0 ? Math.max(roll, go(t - 1, s + k, 0)) : roll
      memo.set(key, best)
      return best
    }
    return go(turns, 0, 0)
  }

  it('is five in six for a target any roll but a 1 reaches', () => {
    expect(winChance(2, 1)).toBeCloseTo(5 / 6, 12)
  })

  it('is nil with no turns', () => {
    expect(winChance(5, 0)).toBe(0)
  })

  it('agrees with trying every choice', () => {
    for (const [target, turns] of [
      [10, 2],
      [20, 3],
      [31, 4],
      [53, 5],
    ]) {
      expect(winChance(target, turns)).toBeCloseTo(slow(target, turns), 12)
    }
  })

  it('falls as the target rises and rises with the turns', () => {
    for (let target = 10; target < 80; target += 7) {
      expect(winChance(target + 1, 5)).toBeLessThan(winChance(target, 5))
      expect(winChance(target, 6)).toBeGreaterThan(winChance(target, 5))
    }
  })
})

describe('pigTarget', () => {
  it('asks for the most points the difficulty still wins often enough', () => {
    for (const turns of PIG_TURN_OPTIONS) {
      for (const level of PIG_DIFFICULTIES) {
        const target = pigTarget(turns, level)
        expect(winChance(target, turns)).toBeGreaterThanOrEqual(PIG_WIN_SHARE[level])
        expect(winChance(target + 1, turns)).toBeLessThan(PIG_WIN_SHARE[level])
      }
    }
  })

  it('asks for more as the difficulty and the turns go up', () => {
    expect(pigTarget(5, 'easy')).toBe(42)
    expect(pigTarget(5, 'normal')).toBe(53)
    expect(pigTarget(5, 'hard')).toBe(67)
    expect(pigTarget(5, 'brutal')).toBe(82)
    expect(pigTarget(3, 'normal')).toBe(35)
    expect(pigTarget(10, 'normal')).toBe(96)
  })

  it('reads values it does not know as the defaults', () => {
    expect(pigTarget(5, 'nonsense')).toBe(pigTarget(5, 'normal'))
    expect(pigTarget(99, 'normal')).toBe(pigTarget(10, 'normal'))
    expect(pigTarget('five', 'normal')).toBe(pigTarget(5, 'normal'))
  })
})

describe('summaries and the estimate', () => {
  it('puts a task in a line', () => {
    expect(pigSummary('3 rounds', { target: 53, turns: 5 })).toBe('3 rounds · 53 points in 5 turns')
  })

  it('expects more rounds than are needed, by the odds of one', () => {
    const e = pigEstimate({ minRounds: 3, maxRounds: 3, turns: 5, difficulty: 'normal' })
    expect(e.target).toBe(53)
    expect(e.turns).toBe(5)
    expect(e.win).toBeCloseTo(0.504, 3)
    expect(e.minRounds).toBe(6)
    expect(e.maxRounds).toBe(6)
    expect(e.minMs).toBe(e.maxMs)
    const hard = pigEstimate({ minRounds: 3, maxRounds: 3, turns: 5, difficulty: 'brutal' })
    expect(hard.minRounds).toBeGreaterThan(e.minRounds)
    expect(hard.minMs).toBeGreaterThan(e.minMs)
  })

  it('never expects fewer rounds than have to be won', () => {
    const e = pigEstimate({ minRounds: 1, maxRounds: 1, turns: 3, difficulty: 'easy' })
    expect(e.minRounds).toBeGreaterThanOrEqual(1)
    expect(pigEstimate({ minRounds: 0, maxRounds: 9999, turns: 3, difficulty: 'easy' }).maxRounds).toBe(
      Math.round(PIG_MAX_ROUNDS / e.win),
    )
  })

  it('describes a draft for the editor', () => {
    expect(describePig({ minRounds: 1, maxRounds: 1, turns: 5, difficulty: 'normal' })).toBe(
      'A round asks for 53 points in 5 turns, which the best play manages about 50% of the time. Expect about 2 rounds played (2 min).',
    )
    expect(describePig({ minRounds: 2, maxRounds: 5, turns: 6, difficulty: 'hard' })).toBe(
      'A round asks for 76 points in 6 turns, which the best play manages about 34% of the time. Expect about 6–15 rounds played (6 min to 14 min).',
    )
  })
})
