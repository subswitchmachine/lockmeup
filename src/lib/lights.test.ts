import { describe, expect, it } from 'vitest'
import {
  LIGHTS_MAX_PRESSES,
  LIGHTS_MAX_SIZE,
  LIGHTS_MIN_SIZE,
  LIGHTS_SIZE_OPTIONS,
  allOut,
  clampLightsSize,
  clampPresses,
  lightsGrid,
  maxScramble,
  pressLight,
  readLights,
  scrambleLights,
} from './lights'
import { seeded } from './random'

const dark = (n: number): boolean[] => new Array(n).fill(false)
/** The tiles that are lit, by number. */
const on = (lit: boolean[]) => lit.flatMap((l, i) => (l ? [i] : []))

describe('values of unknown origin', () => {
  it('holds a size to the range on offer', () => {
    expect(clampLightsSize(5)).toBe(5)
    expect(clampLightsSize(5.9)).toBe(5)
    expect(clampLightsSize(0)).toBe(LIGHTS_MIN_SIZE)
    expect(clampLightsSize(99)).toBe(LIGHTS_MAX_SIZE)
    expect(clampLightsSize(NaN)).toBe(LIGHTS_MIN_SIZE)
    expect(LIGHTS_SIZE_OPTIONS).toEqual([3, 4, 5, 6, 7, 8])
  })

  it('holds the presses to what the largest board allows', () => {
    expect(LIGHTS_MAX_PRESSES).toBe(48)
    expect(clampPresses(6)).toBe(6)
    expect(clampPresses(0)).toBe(1)
    expect(clampPresses(9999)).toBe(48)
    expect(clampPresses(NaN)).toBe(1)
  })
})

describe('lightsGrid', () => {
  it('puts the size on the shorter side and follows the image on the longer', () => {
    expect(lightsGrid(4, 2 / 3)).toEqual({ cols: 4, rows: 6 })
    expect(lightsGrid(4, 3 / 2)).toEqual({ cols: 6, rows: 4 })
    expect(lightsGrid(5, 1)).toEqual({ cols: 5, rows: 5 })
  })

  it('holds the size and the longer side to what can be shown', () => {
    expect(lightsGrid(1, 1)).toEqual({ cols: 3, rows: 3 })
    expect(lightsGrid(8, 10)).toEqual({ cols: 12, rows: 8 })
    expect(lightsGrid(99, 1 / 10)).toEqual({ cols: 8, rows: 12 })
    expect(lightsGrid(4, NaN)).toEqual({ cols: 4, rows: 4 })
  })
})

describe('pressLight', () => {
  // Three by three:  0 1 2 / 3 4 5 / 6 7 8
  it('switches a light and the ones above, below and beside it', () => {
    expect(on(pressLight(dark(9), 3, 3, 4))).toEqual([1, 3, 4, 5, 7])
  })

  it('has fewer neighbours at an edge, and does not wrap round', () => {
    expect(on(pressLight(dark(9), 3, 3, 0))).toEqual([0, 1, 3])
    expect(on(pressLight(dark(9), 3, 3, 5))).toEqual([2, 4, 5, 8])
    expect(on(pressLight(dark(9), 3, 3, 8))).toEqual([5, 7, 8])
  })

  it('puts out what was lit, so pressing twice changes nothing', () => {
    const once = pressLight(dark(9), 3, 3, 4)
    expect(on(pressLight(once, 3, 3, 1))).toEqual([0, 2, 3, 5, 7])
    expect(allOut(pressLight(once, 3, 3, 4))).toBe(true)
  })

  it('leaves the lights it was given untouched', () => {
    const lit = dark(9)
    pressLight(lit, 3, 3, 4)
    expect(allOut(lit)).toBe(true)
    expect(allOut(pressLight(lit, 3, 3, 99))).toBe(true)
  })
})

describe('scrambleLights', () => {
  it('gives a puzzle that the presses asked for can make', () => {
    const rand = seeded(9)
    for (let i = 0; i < 50; i++) {
      const puzzle = scrambleLights(4, 6, 5, rand)
      expect(puzzle.lit).toHaveLength(24)
      expect(puzzle.presses).toBe(5)
      expect(allOut(puzzle.lit)).toBe(false)
      // Five presses switch at most five lights each.
      expect(on(puzzle.lit).length).toBeLessThanOrEqual(25)
    }
  })

  it('gives a puzzle that can be solved, and stays solvable whatever is pressed', () => {
    // Five by five has a known way to tell: try each way of pressing the top
    // row, then put out each lit tile by pressing the one below it.
    const solvable = (start: boolean[]): boolean => {
      for (let mask = 0; mask < 32; mask++) {
        let b = start
        for (let c = 0; c < 5; c++) if (mask & (1 << c)) b = pressLight(b, 5, 5, c)
        for (let r = 1; r < 5; r++) {
          for (let c = 0; c < 5; c++) if (b[(r - 1) * 5 + c]) b = pressLight(b, 5, 5, r * 5 + c)
        }
        if (allOut(b)) return true
      }
      return false
    }
    const rand = seeded(21)
    for (let i = 0; i < 20; i++) {
      const puzzle = scrambleLights(5, 5, 7, rand)
      expect(solvable(puzzle.lit)).toBe(true)
      expect(solvable(pressLight(puzzle.lit, 5, 5, i))).toBe(true)
    }
    // A single light on its own is a position no presses can make.
    const lone = dark(25)
    lone[0] = true
    expect(solvable(lone)).toBe(false)
  })

  it('presses no more than half the lights of its board', () => {
    expect(maxScramble(9)).toBe(5)
    expect(maxScramble(24)).toBe(12)
    expect(maxScramble(0)).toBe(1)
    expect(scrambleLights(3, 3, 40, seeded(2)).presses).toBe(5)
    expect(scrambleLights(8, 12, 999, seeded(2)).presses).toBe(48)
    expect(scrambleLights(3, 3, 0, seeded(2)).presses).toBe(1)
  })

  it('never starts solved', () => {
    // On a four by four board some sets of presses cancel out and leave it dark.
    for (let seed = 0; seed < 200; seed++) {
      expect(allOut(scrambleLights(4, 4, 4, seeded(seed)).lit)).toBe(false)
      expect(allOut(scrambleLights(4, 4, 8, seeded(seed)).lit)).toBe(false)
    }
  })
})

describe('readLights', () => {
  it('reads saved lights back', () => {
    expect(readLights([1, 0, 0, 1], 4)).toEqual([true, false, false, true])
    expect(readLights([true, false], 2)).toEqual([true, false])
  })

  it('turns down anything that is not the lights of this grid', () => {
    expect(readLights([1, 0, 0], 4)).toBeNull()
    expect(readLights([1, 0, 0, 2], 4)).toBeNull()
    expect(readLights([1, 0, 0, 'x'], 4)).toBeNull()
    expect(readLights('1001', 4)).toBeNull()
    expect(readLights(null, 4)).toBeNull()
  })
})
