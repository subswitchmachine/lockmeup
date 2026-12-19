// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_PUZZLE_BACKGROUND,
  PATTERN_TILE,
  PUZZLE_COLORS,
  PUZZLE_PATTERNS,
  loadPuzzleBackground,
  patternTilePx,
  puzzleBackgroundVars,
  savePuzzleBackground,
} from './puzzleBackground'

const KEY = 'lockmeup:puzzle-background'

beforeEach(() => localStorage.clear())

describe('puzzle background options', () => {
  it('has unique ids and six-digit hex colours', () => {
    const colors = PUZZLE_COLORS.map((c) => c.id)
    const patterns = PUZZLE_PATTERNS.map((p) => p.id)
    expect(new Set(colors).size).toBe(colors.length)
    expect(new Set(patterns).size).toBe(patterns.length)
    for (const c of PUZZLE_COLORS) expect(c.hex).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('defaults to a listed colour and pattern', () => {
    expect(PUZZLE_COLORS.some((c) => c.id === DEFAULT_PUZZLE_BACKGROUND.color)).toBe(true)
    expect(PUZZLE_PATTERNS.some((p) => p.id === DEFAULT_PUZZLE_BACKGROUND.pattern)).toBe(true)
  })
})

describe('saved puzzle background', () => {
  it('is the default when nothing is saved', () => {
    expect(loadPuzzleBackground()).toEqual(DEFAULT_PUZZLE_BACKGROUND)
  })

  it('round-trips a choice', () => {
    savePuzzleBackground({ color: 'felt', pattern: 'dots' })
    expect(loadPuzzleBackground()).toEqual({ color: 'felt', pattern: 'dots' })
  })

  it('replaces an unknown colour or pattern with the default, keeping the other', () => {
    localStorage.setItem(KEY, JSON.stringify({ color: 'felt', pattern: 'gone' }))
    expect(loadPuzzleBackground()).toEqual({ color: 'felt', pattern: 'none' })
    localStorage.setItem(KEY, JSON.stringify({ color: 'gone', pattern: 'grid' }))
    expect(loadPuzzleBackground()).toEqual({ color: 'white', pattern: 'grid' })
  })

  it('survives a corrupt or wrongly shaped value', () => {
    for (const raw of ['not json', 'null', '"felt"', '[]', '{"color":3}']) {
      localStorage.setItem(KEY, raw)
      expect(loadPuzzleBackground()).toEqual(DEFAULT_PUZZLE_BACKGROUND)
    }
  })
})

describe('puzzleBackgroundVars', () => {
  it('draws the pattern in dark ink on light colours and light ink on dark ones', () => {
    const light = puzzleBackgroundVars({ color: 'cream', pattern: 'dots' })
    const dark = puzzleBackgroundVars({ color: 'navy', pattern: 'dots' })
    expect(light['--pz-bg']).toBe('#f3ead8')
    expect(light['--pz-ink']).toContain('0, 0, 0')
    expect(dark['--pz-ink']).toContain('255, 255, 255')
  })

  it('falls back to the first colour for an unknown id', () => {
    expect(puzzleBackgroundVars({ color: 'gone', pattern: 'none' })['--pz-bg']).toBe(PUZZLE_COLORS[0].hex)
  })
})

describe('patternTilePx', () => {
  it('scales with the zoom', () => {
    expect(patternTilePx(1)).toBe(PATTERN_TILE)
    expect(patternTilePx(2)).toBe(PATTERN_TILE * 2)
  })

  it('doubles the repeat when zoomed far out, staying a power-of-two multiple', () => {
    for (const zoom of [0.3, 0.1, 0.05]) {
      const px = patternTilePx(zoom)
      expect(px).toBeGreaterThanOrEqual(20)
      expect(px).toBeLessThan(40)
      expect(Math.log2(px / (PATTERN_TILE * zoom)) % 1).toBeCloseTo(0)
    }
  })

  it('returns a usable size for a nonsense zoom', () => {
    for (const zoom of [0, -1, NaN, Infinity]) expect(patternTilePx(zoom)).toBe(PATTERN_TILE)
  })
})
