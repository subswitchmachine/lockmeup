import { describe, expect, it } from 'vitest'
import {
  WHEEL_MAX_MULTIPLIER,
  WHEEL_MAX_SEGMENTS,
  WHEEL_MAX_SPINS,
  WHEEL_MAX_TOTAL_SPINS,
  WHEEL_MAX_WAIT_MS,
  WHEEL_MIN_MULTIPLIER,
  WHEEL_MULTIPLIERS,
  WHEEL_PRESETS,
  WHEEL_SPIN_TURNS,
  buildWheel,
  capToMs,
  clampMultiplier,
  clampSpins,
  describeWheel,
  drawSpins,
  estimateWheel,
  historyText,
  landingFraction,
  multiplierLabel,
  newWheelRow,
  restRotation,
  segmentLabel,
  segmentText,
  segmentTone,
  spinEase,
  spinTarget,
  tallySpins,
  wedgeAt,
  wedgeCount,
  wedgePath,
  wheelCapped,
  wheelProblem,
  wheelWaitMs,
  type WheelPreset,
  type WheelSegment,
  type WheelSegmentDraft,
} from './wheel'

const MIN = 60_000

const row = (over: Partial<WheelSegmentDraft> = {}): WheelSegmentDraft => ({
  amount: 0,
  unit: 'minutes',
  subtract: false,
  multiplier: 1,
  spinAgain: false,
  mystery: false,
  copies: 1,
  ...over,
})

const seg = (over: Partial<WheelSegment> = {}): WheelSegment => ({
  addMs: 0,
  multiplier: 1,
  spinAgain: false,
  mystery: false,
  ...over,
})

const noCap = { enabled: false, amount: 1, unit: 'hours' } as const

/** A `rand` that returns the given values in turn, then repeats the last. */
const fixed = (...values: number[]) => {
  let i = 0
  return () => values[Math.min(i++, values.length - 1)]
}

describe('clampSpins', () => {
  it('holds a spin count to 1 through the maximum', () => {
    expect(clampSpins(0)).toBe(1)
    expect(clampSpins(-4)).toBe(1)
    expect(clampSpins(7.9)).toBe(7)
    expect(clampSpins(9999)).toBe(WHEEL_MAX_SPINS)
    expect(clampSpins(Number.NaN)).toBe(1)
  })
})

describe('clampMultiplier', () => {
  it('never lets a multiplier be zero or less', () => {
    expect(clampMultiplier(0)).toBe(1)
    expect(clampMultiplier(-2)).toBe(1)
    expect(clampMultiplier(Number.NaN)).toBe(1)
    expect(clampMultiplier(Number.POSITIVE_INFINITY)).toBe(1)
  })

  it('holds a multiplier to the supported range', () => {
    expect(clampMultiplier(0.001)).toBe(WHEEL_MIN_MULTIPLIER)
    expect(clampMultiplier(500)).toBe(WHEEL_MAX_MULTIPLIER)
    expect(clampMultiplier(1.5)).toBe(1.5)
  })

  it('offers no multiplier of zero', () => {
    expect(WHEEL_MULTIPLIERS.every((m) => m > 0)).toBe(true)
  })
})

describe('wedgeCount and wheelProblem', () => {
  it('counts every copy of every row', () => {
    expect(wedgeCount([row({ copies: 3 }), row({ copies: 2 }), row()])).toBe(6)
  })

  it('accepts a wheel of two or more wedges', () => {
    expect(wheelProblem([row({ amount: 5, copies: 2 })])).toBeNull()
    expect(wheelProblem([row({ amount: 5 }), row({ spinAgain: true })])).toBeNull()
  })

  it('rejects a wheel with fewer than two wedges', () => {
    expect(wheelProblem([])).toMatch(/at least 2 wedges/)
    expect(wheelProblem([row({ amount: 5 })])).toMatch(/at least 2 wedges/)
  })

  it('rejects a wheel with too many wedges', () => {
    expect(wheelProblem([row({ copies: 20 }), row({ copies: 5 })])).toMatch(/at most 24 wedges/)
  })

  it('rejects a wheel on which every wedge spins again', () => {
    expect(wheelProblem([row({ spinAgain: true, copies: 3 })])).toMatch(/never run out/)
  })
})

describe('WHEEL_PRESETS', () => {
  const presets = Object.keys(WHEEL_PRESETS) as WheelPreset[]

  it('are all wheels that can be saved', () => {
    for (const preset of presets) {
      expect(wheelProblem(WHEEL_PRESETS[preset].rows())).toBeNull()
    }
  })

  it('hand out fresh rows each time', () => {
    const a = WHEEL_PRESETS.standard.rows()
    a[0].amount = 999
    expect(WHEEL_PRESETS.standard.rows()[0].amount).not.toBe(999)
  })

  it('never put two like wedges side by side', () => {
    for (const preset of presets) {
      const wheel = buildWheel(WHEEL_PRESETS[preset].rows())
      const labels = wheel.map(segmentLabel)
      labels.forEach((label, i) => {
        expect(label, `${preset} wedge ${i}`).not.toBe(labels[(i + 1) % labels.length])
      })
    }
  })
})

describe('buildWheel', () => {
  it('makes one wedge per copy', () => {
    const wheel = buildWheel([row({ amount: 5, copies: 3 }), row({ multiplier: 2 })])
    expect(wheel).toHaveLength(4)
    expect(wheel.filter((s) => s.addMs === 5 * MIN)).toHaveLength(3)
    expect(wheel.filter((s) => s.multiplier === 2)).toHaveLength(1)
  })

  it('turns a row into time, a multiplier and a spin-again flag', () => {
    const [a] = buildWheel([
      row({ amount: 2, unit: 'hours', multiplier: 1.5, spinAgain: true, copies: 2 }),
    ])
    expect(a).toEqual({ addMs: 2 * 3_600_000, multiplier: 1.5, spinAgain: true, mystery: false })
  })

  it('makes time negative on a row that takes time off', () => {
    const wheel = buildWheel([row({ amount: 10, subtract: true }), row({ amount: 5 })])
    expect(wheel.map((s) => s.addMs).sort((a, b) => a - b)).toEqual([-10 * MIN, 5 * MIN])
  })

  it('spreads the copies of a row round the wheel', () => {
    const wheel = buildWheel([row({ amount: 1, copies: 4 }), row({ amount: 2, copies: 4 })])
    expect(wheel.map((s) => s.addMs / MIN)).toEqual([1, 2, 1, 2, 1, 2, 1, 2])
  })

  it('builds the same wheel every time', () => {
    const rows = WHEEL_PRESETS.cruel.rows()
    expect(buildWheel(rows)).toEqual(buildWheel(rows))
  })

  it('marks only the mystery rows, unless the wheel is blind', () => {
    const rows = [row({ amount: 5, mystery: true }), row({ amount: 10 })]
    expect(buildWheel(rows).filter((s) => s.mystery)).toHaveLength(1)
    expect(buildWheel(rows, true).every((s) => s.mystery)).toBe(true)
  })

  it('drops wedges past the limit', () => {
    const wheel = buildWheel([row({ amount: 1, copies: 20 }), row({ amount: 2, copies: 20 })])
    expect(wheel).toHaveLength(WHEEL_MAX_SEGMENTS)
  })

  it('pads a wheel of one wedge out to two', () => {
    const wheel = buildWheel([row({ amount: 5 })])
    expect(wheel).toHaveLength(2)
    expect(wheel[1]).toEqual(wheel[0])
  })

  it('falls back to the standard wheel when there are no rows', () => {
    expect(buildWheel([])).toEqual(buildWheel(WHEEL_PRESETS.standard.rows()))
  })

  it('cleans up values a share code could carry', () => {
    const [a] = buildWheel([
      row({ amount: Number.NaN, multiplier: 0, copies: -3 }),
      row({ amount: -5, multiplier: 9999, copies: Number.NaN }),
    ])
    expect(a).toEqual({ addMs: 0, multiplier: 1, spinAgain: false, mystery: false })
    const all = buildWheel([row({ amount: -5, multiplier: 9999 }), row()])
    expect(all[0].addMs).toBe(0)
    expect(all[0].multiplier).toBe(WHEEL_MAX_MULTIPLIER)
  })

  it('gives "Add wedge" a row that adds time', () => {
    expect(buildWheel([newWheelRow(), newWheelRow()])[0].addMs).toBeGreaterThan(0)
  })
})

describe('capToMs', () => {
  it('is null when the cap is off', () => {
    expect(capToMs({ enabled: false, amount: 2, unit: 'hours' })).toBeNull()
  })

  it('converts an enabled cap', () => {
    expect(capToMs({ enabled: true, amount: 2, unit: 'hours' })).toBe(7_200_000)
  })

  it('never turns a broken cap into no cap', () => {
    expect(capToMs({ enabled: true, amount: 0, unit: 'hours' })).toBe(1000)
    expect(capToMs({ enabled: true, amount: Number.NaN, unit: 'hours' })).toBe(1000)
    expect(capToMs({ enabled: true, amount: 99999, unit: 'days' })).toBe(WHEEL_MAX_WAIT_MS)
  })
})

describe('drawSpins', () => {
  const wheel = [seg({ addMs: MIN }), seg({ addMs: 2 * MIN }), seg({ spinAgain: true }), seg()]

  it('draws one wedge per spin', () => {
    expect(drawSpins(wheel, 3, fixed(0, 0.3, 0.99))).toEqual([0, 1, 3])
  })

  it('adds a spin for each landing on "spin again"', () => {
    // Spin 2 of 2 lands on the spin-again wedge, so a third spin follows.
    expect(drawSpins(wheel, 2, fixed(0, 0.6, 0.3))).toEqual([0, 2, 1])
  })

  it('stops at the overall limit on a wheel that only spins again', () => {
    const again = [seg({ spinAgain: true }), seg({ spinAgain: true })]
    expect(drawSpins(again, 5, fixed(0))).toHaveLength(WHEEL_MAX_TOTAL_SPINS)
  })

  it('stays on the wheel when the generator returns its upper bound', () => {
    expect(drawSpins(wheel, 1, fixed(1))).toEqual([3])
  })

  it('draws with Math.random by default', () => {
    const landed = drawSpins(wheel, 10)
    expect(landed.length).toBeGreaterThanOrEqual(10)
    expect(landed.every((i) => i >= 0 && i < wheel.length)).toBe(true)
  })
})

describe('tallySpins and wheelWaitMs', () => {
  const wheel = [
    seg({ addMs: 10 * MIN }),
    seg({ addMs: 30 * MIN }),
    seg({ multiplier: 2 }),
    seg({ multiplier: 0.5 }),
    seg({ addMs: -20 * MIN }),
    seg({ spinAgain: true }),
  ]

  it('adds up time and multiplies the multipliers', () => {
    const tally = tallySpins(wheel, [0, 1, 2], 3)
    expect(tally).toEqual({ sumMs: 40 * MIN, multiplier: 2, granted: 3 })
    expect(wheelWaitMs(tally, null)).toBe(80 * MIN)
  })

  it('applies a multiplier to the final total, wherever in the run it landed', () => {
    const first = wheelWaitMs(tallySpins(wheel, [2, 0, 1], 3), null)
    const last = wheelWaitMs(tallySpins(wheel, [0, 1, 2], 3), null)
    expect(first).toBe(80 * MIN)
    expect(first).toBe(last)
  })

  it('compounds several multipliers', () => {
    expect(wheelWaitMs(tallySpins(wheel, [0, 2, 2, 3], 4), null)).toBe(20 * MIN)
  })

  it('never lets time taken off push the sum below zero', () => {
    // 10 − 20 floors at 0, then +30.
    expect(tallySpins(wheel, [0, 4, 1], 3).sumMs).toBe(30 * MIN)
    expect(tallySpins(wheel, [4], 1).sumMs).toBe(0)
  })

  it('counts a granted spin for each "spin again"', () => {
    expect(tallySpins(wheel, [5, 0, 5, 1], 2).granted).toBe(4)
  })

  it('adds up only the spins asked for', () => {
    expect(tallySpins(wheel, [0, 1, 2], 3, 1)).toEqual({ sumMs: 10 * MIN, multiplier: 1, granted: 3 })
    expect(tallySpins(wheel, [0, 1, 2], 3, 0)).toEqual({ sumMs: 0, multiplier: 1, granted: 3 })
  })

  it('skips a landing that points off the wheel', () => {
    expect(tallySpins(wheel, [0, 99], 2).sumMs).toBe(10 * MIN)
  })

  it('holds the wait to the cap', () => {
    const tally = tallySpins(wheel, [1, 2, 2], 3)
    expect(wheelWaitMs(tally, null)).toBe(120 * MIN)
    expect(wheelWaitMs(tally, 45 * MIN)).toBe(45 * MIN)
    expect(wheelCapped(tally, 45 * MIN)).toBe(true)
    expect(wheelCapped(tally, 500 * MIN)).toBe(false)
    expect(wheelCapped(tally, null)).toBe(false)
  })

  it('holds the wait to the overall limit, even for absurd totals', () => {
    expect(wheelWaitMs({ sumMs: 1e12, multiplier: 1e9, granted: 1 }, null)).toBe(WHEEL_MAX_WAIT_MS)
    expect(wheelWaitMs({ sumMs: 1e300, multiplier: 1e300, granted: 1 }, null)).toBe(
      WHEEL_MAX_WAIT_MS,
    )
  })

  it('rounds the wait to whole seconds', () => {
    expect(wheelWaitMs({ sumMs: 1000, multiplier: 1.5, granted: 1 }, null)).toBe(2000)
  })
})

describe('labels', () => {
  it('writes a multiplier with a fraction sign where there is one', () => {
    expect(multiplierLabel(2)).toBe('×2')
    expect(multiplierLabel(1.5)).toBe('×1.5')
    expect(multiplierLabel(0.5)).toBe('×½')
    expect(multiplierLabel(1.125)).toBe('×1.13')
  })

  it('labels a wedge by everything it does', () => {
    expect(segmentLabel(seg({ addMs: 15 * MIN }))).toBe('+15m')
    expect(segmentLabel(seg({ addMs: -10 * MIN }))).toBe('−10m')
    expect(segmentLabel(seg({ multiplier: 2 }))).toBe('×2')
    expect(segmentLabel(seg({ spinAgain: true }))).toBe('↻')
    expect(segmentLabel(seg({ addMs: 90 * MIN, multiplier: 0.5, spinAgain: true }))).toBe(
      '+1h 30m ×½ ↻',
    )
    expect(segmentLabel(seg())).toBe('Safe')
  })

  it('spells a wedge out for the landing line', () => {
    expect(segmentText(seg({ addMs: 15 * MIN, spinAgain: true }))).toBe('+15m · spin again')
    expect(segmentText(seg())).toBe('Nothing')
  })

  it('lists the landings of a run, cut short when long', () => {
    const wheel = [seg({ addMs: MIN }), seg({ multiplier: 2 })]
    expect(historyText(wheel, [0, 1, 0])).toBe('+1m, ×2, +1m')
    expect(historyText(wheel, [0, 1, 0, 1], 2)).toBe('+1m, ×2, … 2 more')
  })
})

describe('segmentTone', () => {
  it('picks the colour family by what matters most', () => {
    expect(segmentTone(seg({ addMs: MIN }))).toBe('time')
    expect(segmentTone(seg({ addMs: MIN, multiplier: 2 }))).toBe('harsh')
    expect(segmentTone(seg({ multiplier: 0.5 }))).toBe('kind')
    expect(segmentTone(seg({ addMs: -MIN }))).toBe('kind')
    expect(segmentTone(seg({ spinAgain: true }))).toBe('again')
    expect(segmentTone(seg({ addMs: MIN, spinAgain: true }))).toBe('time')
    expect(segmentTone(seg())).toBe('safe')
  })

  it('keeps a mystery wedge grey until it is revealed', () => {
    const mystery = seg({ addMs: MIN, mystery: true })
    expect(segmentTone(mystery, false)).toBe('mystery')
    expect(segmentTone(mystery, true)).toBe('time')
  })
})

describe('wheel geometry', () => {
  it('rests each wedge under the pointer', () => {
    for (const n of [2, 3, 8, 24]) {
      for (let i = 0; i < n; i++) {
        for (const fraction of [0.06, 0.5, 0.94]) {
          expect(wedgeAt(restRotation(i, fraction, n), n)).toBe(i)
        }
      }
    }
  })

  it('aims a spin at its wedge, after the full turns', () => {
    const n = 8
    for (const from of [0, 17.5, 359, 5000]) {
      for (let i = 0; i < n; i++) {
        const to = spinTarget(from, i, 0.3, n)
        expect(to).toBeGreaterThanOrEqual(from + WHEEL_SPIN_TURNS * 360)
        expect(to).toBeLessThan(from + (WHEEL_SPIN_TURNS + 1) * 360)
        expect(wedgeAt(to, n)).toBe(i)
      }
    }
  })

  it('eases from 0 to 1 without going backwards', () => {
    expect(spinEase(-1)).toBe(0)
    expect(spinEase(0)).toBe(0)
    expect(spinEase(1)).toBe(1)
    expect(spinEase(2)).toBe(1)
    let previous = 0
    for (let t = 0.05; t < 1; t += 0.05) {
      const now = spinEase(t)
      expect(now).toBeGreaterThan(previous)
      previous = now
    }
  })

  it('lands inside the wedge, clear of its edges', () => {
    for (const kind of [0, 0.1, 0.2, 0.33, 0.5, 0.99]) {
      for (const where of [0, 0.5, 0.999]) {
        const fraction = landingFraction(fixed(kind, where))
        expect(fraction).toBeGreaterThan(0.05)
        expect(fraction).toBeLessThan(0.95)
      }
    }
  })

  it('draws a wedge as a slice from the centre', () => {
    expect(wedgePath(0, 4, 100)).toBe('M0 0L0 -100A100 100 0 0 1 100 0Z')
    expect(wedgePath(1, 2, 50)).toBe('M0 0L0 50A50 50 0 0 1 0 -50Z')
  })
})

describe('estimateWheel', () => {
  it('is exact for a wheel with nothing left to chance', () => {
    const e = estimateWheel({
      segments: [row({ amount: 10, copies: 4 })],
      minSpins: 3,
      maxSpins: 3,
      cap: noCap,
    })
    expect(e).toEqual({ medianMs: 30 * MIN, highMs: 30 * MIN, meanSpins: 3, fixedSpins: true })
  })

  it('gives the same answer every time', () => {
    const draft = { segments: WHEEL_PRESETS.cruel.rows(), minSpins: 2, maxSpins: 6, cap: noCap }
    expect(estimateWheel(draft)).toEqual(estimateWheel(draft))
  })

  it('counts the extra spins a "spin again" wedge brings', () => {
    const e = estimateWheel({
      segments: [row({ amount: 1 }), row({ spinAgain: true })],
      minSpins: 4,
      maxSpins: 4,
      cap: noCap,
    })
    // Half the wedges spin again, so a run takes about twice its spins.
    expect(e.fixedSpins).toBe(false)
    expect(e.meanSpins).toBeGreaterThan(7)
    expect(e.meanSpins).toBeLessThan(9)
  })

  it('puts the unlucky run above the typical one when multipliers are in play', () => {
    const e = estimateWheel({
      segments: WHEEL_PRESETS.cruel.rows(),
      minSpins: 5,
      maxSpins: 5,
      cap: noCap,
    })
    expect(e.highMs).toBeGreaterThan(e.medianMs * 2)
  })

  it('respects the cap', () => {
    const e = estimateWheel({
      segments: WHEEL_PRESETS.cruel.rows(),
      minSpins: 10,
      maxSpins: 10,
      cap: { enabled: true, amount: 30, unit: 'minutes' },
    })
    expect(e.highMs).toBe(30 * MIN)
  })
})

describe('describeWheel', () => {
  it('states the wait and spins of a wheel with nothing left to chance', () => {
    expect(
      describeWheel({
        segments: [row({ amount: 10, copies: 4 })],
        minSpins: 3,
        maxSpins: 3,
        cap: noCap,
      }),
    ).toBe('Expect a wait of about 30 min from 3 spins.')
  })

  it('adds the unlucky run when luck is involved', () => {
    const text = describeWheel({
      segments: WHEEL_PRESETS.standard.rows(),
      minSpins: 3,
      maxSpins: 3,
      cap: noCap,
    })
    expect(text).toMatch(/^Expect a wait of about \d+ min from about 3\.\d spins\. One run in twenty reaches /)
  })

  it('says so when the typical run has no wait', () => {
    expect(
      describeWheel({
        segments: [row({ copies: 9 }), row({ amount: 5 })],
        minSpins: 1,
        maxSpins: 1,
        cap: noCap,
      }),
    ).toBe('Expect no wait at all from 1 spin. One run in twenty reaches 5 min.')
  })
})
