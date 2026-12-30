import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  JACKPOT_FACE,
  SLOT_FACE_OPTIONS,
  SLOT_MAX_FACES,
  SLOT_MIN_FACES,
  SLOT_WHEELS,
  clampFaces,
  classifySpin,
  describeSlotsOdds,
  faceImage,
  lastWheelDecides,
  restingFaces,
  rollFaces,
  roughDuration,
  slotOdds,
  slotsEstimate,
  spinDistance,
  spinTravel,
  stripFaces,
  stripOffset,
} from './slots'

afterEach(() => vi.restoreAllMocks())

describe('clampFaces', () => {
  it('keeps a face count inside the supported range', () => {
    expect(clampFaces(1)).toBe(SLOT_MIN_FACES)
    expect(clampFaces(7.9)).toBe(7)
    expect(clampFaces(1000)).toBe(SLOT_MAX_FACES)
    expect(clampFaces(Number.NaN)).toBe(SLOT_MIN_FACES)
  })

  it('offers every supported face count in the editor', () => {
    expect(SLOT_FACE_OPTIONS[0]).toBe(SLOT_MIN_FACES)
    expect(SLOT_FACE_OPTIONS.at(-1)).toBe(SLOT_MAX_FACES)
    expect(SLOT_FACE_OPTIONS).toHaveLength(SLOT_MAX_FACES - SLOT_MIN_FACES + 1)
  })
})

describe('slotOdds', () => {
  it('is the face count cubed', () => {
    expect(slotOdds(5)).toBe(125)
    expect(slotOdds(10)).toBe(1000)
  })
})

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

describe('strip geometry', () => {
  it('lays out a strip three cells longer than the wheel', () => {
    expect(stripFaces([10, 11, 12, 13])).toEqual([11, 10, 13, 12, 11, 10, 13])
  })

  // The three cells in view at a position, read off the strip as it is drawn.
  const inView = (order: number[], pos: number) => {
    const strip = stripFaces(order)
    const top = stripOffset(pos, order.length) * strip.length
    expect(Number.isInteger(top)).toBe(true)
    return strip.slice(top, top + 3)
  }

  it('puts the face at a position on the middle row, the next one above it', () => {
    const order = [10, 11, 12, 13]
    expect(inView(order, 0)).toEqual([11, 10, 13])
    expect(inView(order, 1)).toEqual([12, 11, 10])
    expect(inView(order, 3)).toEqual([10, 13, 12])
  })

  it('shows the same cells one whole turn on, so the wrap is seamless', () => {
    const order = [10, 11, 12, 13]
    // Position n is drawn from the top of the strip and position 0 from the
    // bottom: the same three faces at either end.
    const strip = stripFaces(order)
    expect(strip.slice(0, 3)).toEqual(strip.slice(order.length))
    expect(stripOffset(4, 4)).toBe(stripOffset(0, 4))
    expect(stripOffset(9, 4)).toBe(stripOffset(1, 4))
  })

  it('always has three cells to show, even mid-turn', () => {
    for (const n of [2, 5, 20]) {
      for (let pos = 0; pos < n * 2; pos += 0.25) {
        const top = stripOffset(pos, n) * (n + 3)
        expect(top).toBeGreaterThan(0)
        expect(top + 3).toBeLessThanOrEqual(n + 3)
      }
    }
  })

  it('works for the smallest wheel', () => {
    expect(inView([0, 1], 0)).toEqual([1, 0, 1])
    expect(inView([0, 1], 1)).toEqual([0, 1, 0])
  })
})

describe('spinDistance', () => {
  it('lands exactly on the target from any start', () => {
    for (const n of [2, 3, 7, 20]) {
      for (let from = 0; from < n; from++) {
        for (let to = 0; to < n; to++) {
          const dist = spinDistance(from, to, n, 29.25)
          expect((from + dist) % n).toBe(to)
        }
      }
    }
  })

  it('stays within half a turn of the nominal distance', () => {
    for (let to = 0; to < 20; to++) {
      const dist = spinDistance(0, to, 20, 60)
      expect(Math.abs(dist - 60)).toBeLessThanOrEqual(10)
    }
  })

  it('always makes at least one full turn', () => {
    expect(spinDistance(3, 3, 20, 1)).toBe(20)
    expect(spinDistance(0, 1, 20, 1)).toBe(21)
  })
})

describe('spinTravel', () => {
  it('starts at zero and ends on the full distance', () => {
    expect(spinTravel(0, 1000, 400, 30)).toBe(0)
    expect(spinTravel(1000, 1000, 400, 30)).toBe(30)
    expect(spinTravel(5000, 1000, 400, 30)).toBe(30)
  })

  it('only ever moves forward and arrives without a jump', () => {
    let prev = 0
    for (let t = 0; t <= 1000; t += 5) {
      const x = spinTravel(t, 1000, 400, 30)
      expect(x).toBeGreaterThanOrEqual(prev)
      prev = x
    }
    expect(30 - spinTravel(999, 1000, 400, 30)).toBeLessThan(0.01)
  })

  it('cruises at a steady speed before braking', () => {
    const a = spinTravel(100, 1000, 400, 30)
    const b = spinTravel(200, 1000, 400, 30)
    const c = spinTravel(300, 1000, 400, 30)
    expect(b - a).toBeCloseTo(c - b, 10)
  })
})

describe('slotsEstimate', () => {
  it('multiplies the odds by the jackpots needed', () => {
    expect(slotsEstimate({ minFaces: 5, maxFaces: 5, minJackpots: 3, maxJackpots: 3 })).toEqual({
      minOdds: 125,
      maxOdds: 125,
      minSpins: 375,
      maxSpins: 375,
    })
  })

  it('spans the best and worst case of two ranges', () => {
    expect(slotsEstimate({ minFaces: 5, maxFaces: 10, minJackpots: 1, maxJackpots: 3 })).toEqual({
      minOdds: 125,
      maxOdds: 1000,
      minSpins: 125,
      maxSpins: 3000,
    })
  })

  it('clamps a face count from outside the supported range', () => {
    const e = slotsEstimate({ minFaces: 1, maxFaces: 500, minJackpots: 1, maxJackpots: 1 })
    expect(e.minOdds).toBe(SLOT_MIN_FACES ** 3)
    expect(e.maxOdds).toBe(SLOT_MAX_FACES ** 3)
  })
})

describe('roughDuration', () => {
  it('picks a unit that fits', () => {
    expect(roughDuration(24_000)).toBe('24 sec')
    expect(roughDuration(375_000)).toBe('6 min')
    expect(roughDuration(3_000_000)).toBe('50 min')
    expect(roughDuration(10_125_000)).toBe('2.8 h')
    expect(roughDuration(24_000_000)).toBe('6.7 h')
    expect(roughDuration(20 * 3_600_000)).toBe('20 h')
    expect(roughDuration(3.5 * 86_400_000)).toBe('3.5 days')
  })
})

describe('describeSlotsOdds', () => {
  it('states fixed odds, spins and time', () => {
    expect(describeSlotsOdds({ minFaces: 5, maxFaces: 5, minJackpots: 1, maxJackpots: 1 })).toBe(
      'Jackpot odds: 1 in 125 per spin. Expect about 125 spins (6 min).',
    )
  })

  it('states ranges when either setting is random', () => {
    expect(describeSlotsOdds({ minFaces: 5, maxFaces: 10, minJackpots: 1, maxJackpots: 3 })).toBe(
      'Jackpot odds: 1 in 125 to 1 in 1,000 per spin. Expect about 125–3,000 spins (6 min to 2.5 h).',
    )
  })
})
