import { afterEach, describe, expect, it, vi } from 'vitest'
import { SLOT_WHEELS } from './slots'
import {
  JACKPOT_FACE,
  classifySpin,
  faceImage,
  lastWheelDecides,
  restingFaces,
  rollFaces,
} from './slotsLegacy'

afterEach(() => vi.restoreAllMocks())

describe('faceImage', () => {
  it('has no image for the jackpot face', () => {
    expect(faceImage(JACKPOT_FACE, ['a', 'b'])).toBeNull()
  })

  it('maps the other faces onto the images in order', () => {
    expect(faceImage(1, ['a', 'b'])).toBe('a')
    expect(faceImage(2, ['a', 'b'])).toBe('b')
  })

  it('repeats images when the wheel has more faces than the pool had images', () => {
    expect(faceImage(3, ['a', 'b'])).toBe('a')
    expect(faceImage(4, ['a', 'b'])).toBe('b')
  })
})

describe('classifySpin', () => {
  const images = ['a', 'b', 'c']

  it('calls three keys a jackpot', () => {
    expect(classifySpin([0, 0, 0], images)).toEqual({ kind: 'jackpot' })
  })

  it('calls three of the same image a triple, naming the image', () => {
    expect(classifySpin([2, 2, 2], images)).toEqual({ kind: 'triple', imageId: 'b' })
  })

  it('treats repeated images on different faces as the same image', () => {
    expect(classifySpin([1, 3, 1], ['a', 'b'])).toEqual({ kind: 'triple', imageId: 'a' })
  })

  it('counts the keys in a miss', () => {
    expect(classifySpin([0, 0, 2], images)).toEqual({ kind: 'miss', keys: 2 })
    expect(classifySpin([1, 2, 3], images)).toEqual({ kind: 'miss', keys: 0 })
  })
})

describe('lastWheelDecides', () => {
  const images = ['a', 'b', 'c']

  it('is true when the first two wheels show keys', () => {
    expect(lastWheelDecides([0, 0, 0], images)).toBe(true)
    expect(lastWheelDecides([0, 0, 2], images)).toBe(true)
  })

  it('is true when the first two wheels show the same image', () => {
    expect(lastWheelDecides([2, 2, 2], images)).toBe(true)
    expect(lastWheelDecides([2, 2, 0], images)).toBe(true)
  })

  it('counts a repeated image on different faces as a match', () => {
    expect(lastWheelDecides([1, 3, 2], ['a', 'b'])).toBe(true)
  })

  it('is false when the first two wheels differ', () => {
    expect(lastWheelDecides([0, 1, 1], images)).toBe(false)
    expect(lastWheelDecides([1, 2, 2], images)).toBe(false)
    expect(lastWheelDecides([1, 0, 0], images)).toBe(false)
  })
})

describe('rollFaces', () => {
  it('draws one face per wheel, each within the wheel', () => {
    for (let i = 0; i < 200; i++) {
      const landed = rollFaces(4)
      expect(landed).toHaveLength(SLOT_WHEELS)
      for (const f of landed) {
        expect(Number.isInteger(f)).toBe(true)
        expect(f).toBeGreaterThanOrEqual(0)
        expect(f).toBeLessThan(4)
      }
    }
  })

  it('hits the jackpot at about 1 in faces cubed', () => {
    let jackpots = 0
    const spins = 40_000
    for (let i = 0; i < spins; i++) {
      if (classifySpin(rollFaces(2), ['a']).kind === 'jackpot') jackpots++
    }
    // Expected 1 in 8 (5,000); six standard deviations either side is ±400.
    expect(jackpots).toBeGreaterThan(4600)
    expect(jackpots).toBeLessThan(5400)
  })
})

describe('restingFaces', () => {
  it('never opens on a winning line', () => {
    for (let i = 0; i < 200; i++) {
      expect(classifySpin(restingFaces(3, ['a', 'b']), ['a', 'b']).kind).toBe('miss')
    }
  })

  it('still finds a miss when every roll is a jackpot', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const rest = restingFaces(2, ['a'])
    expect(classifySpin(rest, ['a']).kind).toBe('miss')
  })
})
