import { describe, expect, it } from 'vitest'
import {
  MINES_DENSITIES,
  MINES_MAX_BOARDS,
  MINES_SIZES,
  boardOutcome,
  chord,
  clampBoards,
  clampLayout,
  clampLives,
  describeMines,
  dig,
  firstPlay,
  isBoard,
  mineCounts,
  minesDensity,
  minesEstimate,
  minesLayout,
  minesLeft,
  minesOdds,
  minesSize,
  minesSummary,
  neighbours,
  newBoard,
  readPlay,
  toggleFlag,
  type MinesBoard,
} from './mines'
import { seeded } from './random'

/**
 * Five by five, with a wall of mines down column 4 that stops short of the
 * bottom row. `.` is clear, `M` a mine; squares are numbered along the rows.
 *
 *    . . . M .      0  1  2  3  4
 *    . . . M .      5  6  7  8  9
 *    . . . M .     10 11 12 13 14
 *    . . . M .     15 16 17 18 19
 *    . . . . .     20 21 22 23 24
 *
 * Dealt from square 5, columns 1 to 3 are open: 15 squares. Six safe squares
 * are left, each with a number, so each opens on its own.
 */
const GAP: MinesBoard = { cols: 5, rows: 5, mines: [3, 8, 13, 18], start: 5 }
const GAP_REST = [23, 4, 9, 14, 19, 24]

/**
 * Five by five, with a wall of mines across the middle row. Dealt from square
 * 2, the top two rows are open. The bottom row shows no numbers, so opening
 * one of its squares opens everything below the wall.
 */
const WALL: MinesBoard = { cols: 5, rows: 5, mines: [10, 11, 12, 13, 14], start: 2 }

const sorted = (xs: number[]) => [...xs].sort((a, b) => a - b)

describe('values of unknown origin', () => {
  it('reads an unknown size as medium and an unknown density as normal', () => {
    expect(minesSize('large')).toBe('large')
    expect(minesSize('vast')).toBe('medium')
    expect(minesSize(undefined)).toBe('medium')
    expect(minesDensity('many')).toBe('many')
    expect(minesDensity(7)).toBe('normal')
  })

  it('holds the board count and the lives to their ranges', () => {
    expect(clampBoards(0)).toBe(1)
    expect(clampBoards(3.9)).toBe(3)
    expect(clampBoards(9999)).toBe(MINES_MAX_BOARDS)
    expect(clampBoards(NaN)).toBe(1)
    expect(clampLives(-1)).toBe(0)
    expect(clampLives(2)).toBe(2)
    expect(clampLives(40)).toBe(3)
    expect(clampLives(NaN)).toBe(0)
  })

  it('holds a layout to a board that can be dealt', () => {
    expect(clampLayout(10, 14, 22)).toEqual({ cols: 10, rows: 14, mines: 22 })
    expect(clampLayout(1, 1, 0)).toEqual({ cols: 4, rows: 4, mines: 1 })
    // Room is always left for the starting square and its neighbours.
    expect(clampLayout(4, 4, 999)).toEqual({ cols: 4, rows: 4, mines: 6 })
    expect(clampLayout(500, 500, 10)).toEqual({ cols: 16, rows: 24, mines: 10 })
    expect(clampLayout(NaN, NaN, NaN)).toEqual({ cols: 10, rows: 14, mines: 1 })
  })

  it('works out the board for a size and a density', () => {
    expect(minesLayout('medium', 'normal')).toEqual({ cols: 10, rows: 14, mines: 22 })
    expect(minesLayout('small', 'few')).toEqual({ cols: 8, rows: 11, mines: 11 })
    expect(minesLayout('large', 'many')).toEqual({ cols: 12, rows: 17, mines: 41 })
    expect(minesLayout('nonsense', null)).toEqual({ cols: 10, rows: 14, mines: 22 })
  })
})

describe('neighbours', () => {
  it('gives the squares round a square, fewer at an edge', () => {
    expect(neighbours(5, 5, 0)).toEqual([1, 5, 6])
    expect(neighbours(5, 5, 2)).toEqual([1, 3, 6, 7, 8])
    expect(neighbours(5, 5, 12)).toEqual([6, 7, 8, 11, 13, 16, 17, 18])
    expect(neighbours(5, 5, 24)).toEqual([18, 19, 23])
  })
})

describe('newBoard', () => {
  it('deals the mines asked for, with a start that is clear all round', () => {
    const rand = seeded(7)
    for (let i = 0; i < 50; i++) {
      const board = newBoard(10, 14, 22, rand)
      expect(board.mines).toHaveLength(22)
      expect(new Set(board.mines).size).toBe(22)
      expect(board.mines).toEqual(sorted(board.mines))
      expect(isBoard(board)).toBe(true)
      expect(mineCounts(board)[board.start]).toBe(0)
      // The start and its eight neighbours at the least.
      expect(firstPlay(board).open.length).toBeGreaterThanOrEqual(9)
    }
  })

  it('starts from the area that opens the most', () => {
    const rand = seeded(11)
    for (let i = 0; i < 20; i++) {
      const board = newBoard(8, 11, 14, rand)
      const dealt = firstPlay(board).open.length
      const counts = mineCounts(board)
      for (let cell = 0; cell < 88; cell++) {
        if (board.mines.includes(cell) || counts[cell] !== 0) continue
        expect(firstPlay({ ...board, start: cell }).open.length).toBeLessThanOrEqual(dealt)
      }
    }
  })

  it('deals the smallest board there is', () => {
    const rand = seeded(3)
    for (let i = 0; i < 50; i++) {
      const board = newBoard(4, 4, 1, rand)
      expect(board.mines).toHaveLength(1)
      expect(isBoard(board)).toBe(true)
    }
  })

  it('holds what it is asked for to a board that can be dealt', () => {
    const board = newBoard(2, 2, 500, seeded(1))
    expect(board.cols).toBe(4)
    expect(board.rows).toBe(4)
    expect(board.mines).toHaveLength(6)
    expect(isBoard(board)).toBe(true)
  })
})

describe('isBoard', () => {
  it('accepts a board that can be played', () => {
    expect(isBoard(GAP)).toBe(true)
    expect(isBoard(WALL)).toBe(true)
  })

  it('turns down anything else', () => {
    expect(isBoard(null)).toBe(false)
    expect(isBoard('board')).toBe(false)
    expect(isBoard({ ...GAP, cols: 2 })).toBe(false)
    expect(isBoard({ ...GAP, rows: 400 })).toBe(false)
    expect(isBoard({ ...GAP, mines: [] })).toBe(false)
    expect(isBoard({ ...GAP, mines: [3, 3] })).toBe(false)
    expect(isBoard({ ...GAP, mines: [3, 99] })).toBe(false)
    expect(isBoard({ ...GAP, mines: 'all' })).toBe(false)
    expect(isBoard({ ...GAP, start: -1 })).toBe(false)
    // A start on a mine, or next to one, could not be opened.
    expect(isBoard({ ...GAP, start: 3 })).toBe(false)
    expect(isBoard({ ...GAP, start: 7 })).toBe(false)
  })
})

describe('mineCounts', () => {
  it('counts the mines round every square', () => {
    const counts = mineCounts(GAP)
    expect([...counts.slice(0, 5)]).toEqual([0, 0, 2, 1, 2])
    expect([...counts.slice(20, 25)]).toEqual([0, 0, 1, 1, 1])
    expect(counts[12]).toBe(3)
  })
})

describe('firstPlay', () => {
  it('opens the start and everything that opens from it', () => {
    const play = firstPlay(GAP)
    expect(sorted(play.open)).toEqual([0, 1, 2, 5, 6, 7, 10, 11, 12, 15, 16, 17, 20, 21, 22])
    expect(play.flags).toEqual([])
    expect(play.hits).toEqual([])
    expect(sorted(firstPlay(WALL).open)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })
})

describe('dig', () => {
  it('opens a numbered square on its own', () => {
    const play = dig(GAP, firstPlay(GAP), 23)
    expect(play.open).toHaveLength(16)
    expect(play.open).toContain(23)
    expect(play.hits).toEqual([])
  })

  it('opens the surroundings of a square that shows no number', () => {
    const play = dig(WALL, firstPlay(WALL), 20)
    expect(sorted(play.open)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
  })

  it('hits a mine', () => {
    const play = dig(GAP, firstPlay(GAP), 13)
    expect(play.hits).toEqual([13])
    expect(play.open).toHaveLength(15)
  })

  it('leaves the play as it was for a square that is open, flagged, hit or off the board', () => {
    const dealt = firstPlay(GAP)
    expect(dig(GAP, dealt, 0)).toBe(dealt)
    expect(dig(GAP, dealt, -1)).toBe(dealt)
    expect(dig(GAP, dealt, 25)).toBe(dealt)
    const flagged = toggleFlag(GAP, dealt, 13)
    expect(dig(GAP, flagged, 13)).toBe(flagged)
    const hit = dig(GAP, dealt, 13)
    expect(dig(GAP, hit, 13)).toBe(hit)
  })

  it('does not open a flagged square, or anything through it', () => {
    const flagged = toggleFlag(WALL, firstPlay(WALL), 21)
    const play = dig(WALL, flagged, 20)
    expect(sorted(play.open.filter((c) => c >= 15))).toEqual([15, 16, 20])
    expect(play.flags).toEqual([21])
    // With the flag off, the rest opens from it.
    const rest = dig(WALL, toggleFlag(WALL, play, 21), 21)
    expect(boardOutcome(WALL, rest, 0)).toBe('win')
  })
})

describe('toggleFlag', () => {
  it('flags a covered square and takes the flag off again', () => {
    const dealt = firstPlay(GAP)
    const flagged = toggleFlag(GAP, dealt, 18)
    expect(flagged.flags).toEqual([18])
    expect(toggleFlag(GAP, flagged, 18).flags).toEqual([])
  })

  it('leaves an open square, a hit mine and anything off the board alone', () => {
    const dealt = firstPlay(GAP)
    expect(toggleFlag(GAP, dealt, 0)).toBe(dealt)
    expect(toggleFlag(GAP, dealt, 99)).toBe(dealt)
    const hit = dig(GAP, dealt, 13)
    expect(toggleFlag(GAP, hit, 13)).toBe(hit)
  })
})

describe('chord', () => {
  it('opens the squares round a number once its mines are flagged', () => {
    // Square 22 shows 1: its mine is 18, and 23 is safe.
    const play = chord(GAP, toggleFlag(GAP, firstPlay(GAP), 18), 22)
    expect(play.open).toContain(23)
    expect(play.hits).toEqual([])
    expect(play.flags).toEqual([18])
  })

  it('hits the mine when the flag is on the wrong square', () => {
    const play = chord(GAP, toggleFlag(GAP, firstPlay(GAP), 23), 22)
    expect(play.hits).toEqual([18])
    expect(play.open).not.toContain(23)
  })

  it('counts a mine that was hit as marked', () => {
    const hit = dig(GAP, firstPlay(GAP), 18)
    expect(chord(GAP, hit, 22).open).toContain(23)
  })

  it('does nothing until as many squares are marked as the number shows', () => {
    const dealt = firstPlay(GAP)
    expect(chord(GAP, dealt, 22)).toBe(dealt)
    // Square 12 shows 3, and only two are flagged.
    const two = toggleFlag(GAP, toggleFlag(GAP, dealt, 8), 13)
    expect(chord(GAP, two, 12)).toBe(two)
  })

  it('does nothing on a covered square, one with no number, or one with nothing left to open', () => {
    const dealt = firstPlay(GAP)
    expect(chord(GAP, dealt, 23)).toBe(dealt)
    expect(chord(GAP, dealt, 0)).toBe(dealt)
    // Square 7 shows 3 and all three of its covered neighbours are flagged.
    const three = [3, 8, 13].reduce((p, c) => toggleFlag(GAP, p, c), dealt)
    expect(chord(GAP, three, 7)).toBe(three)
  })
})

describe('boardOutcome', () => {
  it('is won once every square without a mine is open', () => {
    let play = firstPlay(GAP)
    for (const cell of GAP_REST.slice(0, -1)) {
      play = dig(GAP, play, cell)
      expect(boardOutcome(GAP, play, 0)).toBeNull()
    }
    play = dig(GAP, play, GAP_REST[GAP_REST.length - 1])
    expect(boardOutcome(GAP, play, 0)).toBe('win')
  })

  it('is lost at the first mine when the board survives none', () => {
    expect(boardOutcome(GAP, dig(GAP, firstPlay(GAP), 3), 0)).toBe('loss')
  })

  it('is lost one mine after the board has used up what it survives', () => {
    const one = dig(GAP, firstPlay(GAP), 3)
    expect(boardOutcome(GAP, one, 1)).toBeNull()
    const two = dig(GAP, one, 8)
    expect(boardOutcome(GAP, two, 1)).toBe('loss')
    expect(boardOutcome(GAP, two, 2)).toBeNull()
  })

  it('can still be won after a mine it survived', () => {
    const play = GAP_REST.reduce((p, c) => dig(GAP, p, c), dig(GAP, firstPlay(GAP), 3))
    expect(boardOutcome(GAP, play, 1)).toBe('win')
    expect(boardOutcome(GAP, play, 0)).toBe('loss')
  })
})

describe('minesLeft', () => {
  it('takes flags and hits off the mine count, and stops at zero', () => {
    const dealt = firstPlay(GAP)
    expect(minesLeft(GAP, dealt)).toBe(4)
    const flagged = toggleFlag(GAP, dealt, 3)
    expect(minesLeft(GAP, flagged)).toBe(3)
    expect(minesLeft(GAP, dig(GAP, flagged, 8))).toBe(2)
    const many = [3, 4, 9, 14, 19, 24].reduce((p, c) => toggleFlag(GAP, p, c), dealt)
    expect(minesLeft(GAP, many)).toBe(0)
  })
})

describe('readPlay', () => {
  it('reads back a play as it was saved', () => {
    const play = toggleFlag(GAP, dig(GAP, dig(GAP, firstPlay(GAP), 23), 3), 8)
    const read = readPlay(GAP, JSON.parse(JSON.stringify(play)))
    expect(sorted(read.open)).toEqual(sorted(play.open))
    expect(read.flags).toEqual([8])
    expect(read.hits).toEqual([3])
  })

  it('drops whatever cannot be true of the board', () => {
    const read = readPlay(GAP, {
      // A mine can't be open; 99 is off the board; 0 is there twice.
      open: [0, 0, 1, 3, 99, 'x'],
      // An open square can't be flagged, and neither can a hit mine.
      flags: [1, 8, 9, 13],
      // Only a mine can be hit.
      hits: [13, 4],
    })
    expect(read.open).toEqual([0, 1])
    expect(read.flags).toEqual([8, 9])
    expect(read.hits).toEqual([13])
  })

  it('gives the board as dealt when nothing usable was saved', () => {
    const dealt = sorted(firstPlay(GAP).open)
    expect(sorted(readPlay(GAP, null).open)).toEqual(dealt)
    expect(sorted(readPlay(GAP, { open: [] }).open)).toEqual(dealt)
    expect(sorted(readPlay(GAP, { open: 'all', flags: 3 }).open)).toEqual(dealt)
  })
})

describe('minesSummary', () => {
  it('lists the boards, the size and the mines, and the hits survived if any', () => {
    expect(minesSummary('1 board', { cols: 10, rows: 14, mines: 22, lives: 0 })).toBe(
      '1 board · 10×14 · 22 mines',
    )
    expect(minesSummary('2–4 boards', { cols: 8, rows: 11, mines: 1, lives: 1 })).toBe(
      '2–4 boards · 8×11 · 1 mine · survives 1 hit',
    )
    expect(minesSummary('3 boards', { cols: 12, rows: 17, mines: 41, lives: 3 })).toBe(
      '3 boards · 12×17 · 41 mines · survives 3 hits',
    )
  })
})

describe('the estimate', () => {
  it('gives the same odds every time', () => {
    const a = minesOdds(8, 11, 14, 0)
    expect(minesOdds(8, 11, 14, 0)).toEqual(a)
    expect(a.win).toBeGreaterThan(0)
    expect(a.win).toBeLessThanOrEqual(1)
    expect(a.wonMoves).toBeGreaterThan(0)
  })

  it('finds a board with more mines harder, and one that survives hits easier', () => {
    const few = minesOdds(8, 11, 11, 0).win
    const many = minesOdds(8, 11, 18, 0).win
    expect(few).toBeGreaterThan(many)
    expect(minesOdds(8, 11, 18, 2).win).toBeGreaterThan(many)
  })

  it('expects more boards played than asked for when some are lost', () => {
    const e = minesEstimate({ minBoards: 5, maxBoards: 10, size: 'small', density: 'many', lives: 0 })
    expect(e.win).toBeLessThan(0.6)
    expect(e.minBoards).toBeGreaterThan(5)
    expect(e.maxBoards).toBe(Math.round(10 / e.win))
    expect(e.maxMs).toBeCloseTo(e.minMs * 2)
  })

  it('never expects fewer boards than asked for', () => {
    for (const size of MINES_SIZES) {
      for (const density of MINES_DENSITIES) {
        const e = minesEstimate({ minBoards: 1, maxBoards: 1, size, density, lives: 3 })
        expect(e.minBoards).toBeGreaterThanOrEqual(1)
        expect(e.minMs).toBeGreaterThan(0)
      }
    }
  })

  it('describes a draft in boards and time', () => {
    expect(describeMines({ minBoards: 1, maxBoards: 1, size: 'small', density: 'few', lives: 3 })).toMatch(
      /^Careful play clears about \d+% of these boards\. Expect about 1 board played \(.+\)\.$/,
    )
    expect(
      describeMines({ minBoards: 2, maxBoards: 6, size: 'medium', density: 'many', lives: 0 }),
    ).toMatch(/Expect about \d+–\d+ boards played \(.+ to .+\)\.$/)
  })
})
