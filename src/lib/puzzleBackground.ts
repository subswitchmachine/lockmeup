/**
 * The table the jigsaw sits on: a colour plus an optional pattern, chosen from
 * the puzzle's Background menu. The choice is a device preference kept in
 * localStorage, so it carries over to the next puzzle (and the next session).
 *
 * Ids are stored on users' devices, so never change or reuse one. An id that is
 * no longer listed falls back to the default.
 */

export interface PuzzleColor {
  id: string
  label: string
  hex: string
}

export const PUZZLE_COLORS: readonly PuzzleColor[] = [
  { id: 'white', label: 'White', hex: '#ffffff' },
  { id: 'cream', label: 'Cream', hex: '#f3ead8' },
  { id: 'silver', label: 'Light grey', hex: '#c9cbcf' },
  { id: 'grey', label: 'Grey', hex: '#888888' },
  { id: 'charcoal', label: 'Charcoal', hex: '#33363b' },
  { id: 'black', label: 'Black', hex: '#0c0c0d' },
  { id: 'cork', label: 'Cork', hex: '#b98f62' },
  { id: 'sky', label: 'Sky blue', hex: '#b7d6ea' },
  { id: 'rose', label: 'Rose', hex: '#ecc7cf' },
  { id: 'felt', label: 'Felt green', hex: '#2f6b4f' },
  { id: 'teal', label: 'Teal', hex: '#1f6f78' },
  { id: 'navy', label: 'Navy', hex: '#1f2f55' },
  { id: 'plum', label: 'Plum', hex: '#553a66' },
  { id: 'burgundy', label: 'Burgundy', hex: '#6b2233' },
]

/** Each id other than `none` has a matching `.pz-bg--<id>` rule in App.css. */
export const PUZZLE_PATTERNS = [
  { id: 'none', label: 'Plain' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'checks', label: 'Checks' },
  { id: 'diamonds', label: 'Diamonds' },
] as const

export type PuzzlePatternId = (typeof PUZZLE_PATTERNS)[number]['id']

export interface PuzzleBackground {
  /** A `PUZZLE_COLORS` id. */
  color: string
  pattern: PuzzlePatternId
}

export const DEFAULT_PUZZLE_BACKGROUND: PuzzleBackground = { color: 'white', pattern: 'none' }

const KEY = 'lockmeup:puzzle-background'

export function puzzleColor(id: string): PuzzleColor {
  return PUZZLE_COLORS.find((c) => c.id === id) ?? PUZZLE_COLORS[0]
}

/** The saved choice, with anything missing or unrecognised replaced by the default. */
export function loadPuzzleBackground(): PuzzleBackground {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_PUZZLE_BACKGROUND }
    const saved = JSON.parse(raw) as Partial<PuzzleBackground> | null
    return {
      color: PUZZLE_COLORS.some((c) => c.id === saved?.color)
        ? (saved!.color as string)
        : DEFAULT_PUZZLE_BACKGROUND.color,
      pattern: PUZZLE_PATTERNS.find((p) => p.id === saved?.pattern)?.id ?? DEFAULT_PUZZLE_BACKGROUND.pattern,
    }
  } catch {
    // Storage unavailable or the value is corrupt: use the default.
    return { ...DEFAULT_PUZZLE_BACKGROUND }
  }
}

export function savePuzzleBackground(bg: PuzzleBackground): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(bg))
  } catch {
    // Storage unavailable: the choice lasts for this puzzle only.
  }
}

function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 0xff
  const g = (n >> 8) & 0xff
  const b = n & 0xff
  return 0.299 * r + 0.587 * g + 0.114 * b < 140
}

/**
 * CSS custom properties for a background: the colour (`--pz-bg`), a faint
 * contrasting ink the patterns are drawn in (`--pz-ink`), a stronger one for the
 * menu's small pattern thumbnails (`--pz-ink-strong`) and a readable text colour
 * (`--pz-fg`).
 */
export function puzzleBackgroundVars(bg: PuzzleBackground): Record<string, string> {
  const { hex } = puzzleColor(bg.color)
  const dark = isDark(hex)
  return {
    '--pz-bg': hex,
    '--pz-ink': dark ? 'rgba(255, 255, 255, 0.13)' : 'rgba(0, 0, 0, 0.1)',
    '--pz-ink-strong': dark ? 'rgba(255, 255, 255, 0.4)' : 'rgba(0, 0, 0, 0.32)',
    '--pz-fg': dark ? '#f2f2f2' : '#2a2a2a',
  }
}

/** Pattern repeat distance in world pixels (the jigsaw's pieces are 46 wide). */
export const PATTERN_TILE = 48
const MIN_TILE_PX = 20

/**
 * On-screen size of one pattern tile at a zoom level. The pattern scales with
 * the board, but when zoomed far out the repeat doubles (as often as needed) so
 * it never shrinks into noise. Doubling keeps the pattern anchored to the board.
 */
export function patternTilePx(zoom: number): number {
  let px = PATTERN_TILE * zoom
  if (!(px > 0) || !Number.isFinite(px)) return PATTERN_TILE
  while (px < MIN_TILE_PX) px *= 2
  return px
}
