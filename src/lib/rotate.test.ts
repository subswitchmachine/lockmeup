import { describe, expect, it } from 'vitest'
import {
  ROTATE_MAX_SIZE,
  ROTATE_MIN_SIZE,
  ROTATE_SIZE_OPTIONS,
  allUpright,
  clampRotateSize,
  readTurns,
  rotateGrid,
  scrambleTurns,
} from './rotate'
import { seeded } from './random'

describe('clampRotateSize', () => {
  it('holds a size to the range on offer', () => {
    expect(clampRotateSize(4)).toBe(4)
    expect(clampRotateSize(4.8)).toBe(4)
    expect(clampRotateSize(0)).toBe(ROTATE_MIN_SIZE)
    expect(clampRotateSize(99)).toBe(ROTATE_MAX_SIZE)
    expect(clampRotateSize(NaN)).toBe(ROTATE_MIN_SIZE)
  })

  it('offers every size in the range', () => {
    expect(ROTATE_SIZE_OPTIONS[0]).toBe(ROTATE_MIN_SIZE)
    expect(ROTATE_SIZE_OPTIONS[ROTATE_SIZE_OPTIONS.length - 1]).toBe(ROTATE_MAX_SIZE)
    expect(ROTATE_SIZE_OPTIONS).toHaveLength(ROTATE_MAX_SIZE - ROTATE_MIN_SIZE + 1)
  })
})

describe('rotateGrid', () => {
  it('puts the size on the shorter side and follows the image on the longer', () => {
    expect(rotateGrid(4, 2 / 3)).toEqual({ cols: 4, rows: 6 })
    expect(rotateGrid(4, 3 / 2)).toEqual({ cols: 6, rows: 4 })
    expect(rotateGrid(3, 1)).toEqual({ cols: 3, rows: 3 })
  })

  it('holds the size and the longer side to what can be shown', () => {
    expect(rotateGrid(1, 1)).toEqual({ cols: 2, rows: 2 })
    expect(rotateGrid(12, 10)).toEqual({ cols: 24, rows: 12 })
    expect(rotateGrid(99, 1 / 10)).toEqual({ cols: 12, rows: 24 })
  })

  it('takes an image with no shape to be square', () => {
    expect(rotateGrid(4, NaN)).toEqual({ cols: 4, rows: 4 })
    expect(rotateGrid(4, 0)).toEqual({ cols: 4, rows: 4 })
  })
})

describe('scrambleTurns', () => {
  it('gives every tile a turn count from 0 to 3', () => {
    const turns = scrambleTurns(200, seeded(5))
    expect(turns).toHaveLength(200)
    expect(turns.every((t) => Number.isInteger(t) && t >= 0 && t <= 3)).toBe(true)
    expect(new Set(turns).size).toBe(4)
  })

  it('never starts solved', () => {
    // A generator that would leave every tile upright.
    const turns = scrambleTurns(6, () => 0)
    expect(allUpright(turns)).toBe(false)
    expect(turns.filter((t) => t !== 0)).toHaveLength(1)
    // And one at the very top of its range stays in bounds.
    expect(scrambleTurns(3, () => 0.999999).every((t) => t === 3)).toBe(true)
  })

  it('gives at least one tile', () => {
    expect(scrambleTurns(0)).toHaveLength(1)
  })
})

describe('allUpright', () => {
  it('is true once every tile is at a whole number of full turns', () => {
    expect(allUpright([0, 0, 0])).toBe(true)
    expect(allUpright([0, 4, 8])).toBe(true)
    expect(allUpright([0, 1, 0])).toBe(false)
    expect(allUpright([2])).toBe(false)
  })
})

describe('readTurns', () => {
  it('reads saved turns back as quarter turns', () => {
    expect(readTurns([0, 1, 2, 3], 4)).toEqual([0, 1, 2, 3])
    expect(readTurns([4, 5], 2)).toEqual([0, 1])
  })

  it('turns down anything that is not the turns of this grid', () => {
    expect(readTurns([0, 1, 2], 4)).toBeNull()
    expect(readTurns([0, 1, 2, -1], 4)).toBeNull()
    expect(readTurns([0, 1, 2, 0.5], 4)).toBeNull()
    expect(readTurns([0, 1, 2, '3'], 4)).toBeNull()
    expect(readTurns('0123', 4)).toBeNull()
    expect(readTurns(null, 4)).toBeNull()
  })
})
