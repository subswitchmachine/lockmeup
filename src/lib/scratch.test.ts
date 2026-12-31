import { describe, expect, it } from 'vitest'
import { seeded } from './random'
import {
  SCRATCH_COIN,
  GRID_COLS,
  GRID_ROWS,
  MARK_R,
  SCRATCH_ASPECT,
  SCRATCH_MAX_WINS,
  SCRATCH_SHOWCASE_MS,
  SCRATCH_WIN_MS,
  chase,
  clampMarks,
  clampOneIn,
  clampScratchWins,
  clearedShare,
  describeScratch,
  isTicket,
  markFound,
  newGrid,
  newTicket,
  onTicket,
  packGrid,
  scratchCoin,
  scratchEstimate,
  scratchSpeed,
  scratchSummary,
  stamp,
  stampLine,
  ticketState,
  unpackGrid,
  type ScratchTicket,
} from './scratch'

const cell = (col: number, row: number) => row * GRID_COLS + col

describe('scratch settings', () => {
  it('holds the marks, the odds and the wins to their ranges', () => {
    expect([0, 1, 3, 5, 9, NaN].map(clampMarks)).toEqual([1, 1, 3, 5, 5, 1])
    expect([0, 1, 7.9, 50, 400, NaN].map(clampOneIn)).toEqual([1, 1, 7, 50, 50, 3])
    expect([0, 12, 1e6, NaN].map(clampScratchWins)).toEqual([1, 12, SCRATCH_MAX_WINS, 1])
  })

  it('reads an unknown speed as no limit', () => {
    expect(scratchSpeed('slow')).toBe('slow')
    expect(scratchSpeed('crawl')).toBe('crawl')
    expect(scratchSpeed('warp')).toBe('none')
    expect(scratchSpeed(undefined)).toBe('none')
    // A property every object has is not a speed.
    expect(scratchSpeed('toString')).toBe('none')
  })

  it('reads an unknown coin size as the large coin, which is the biggest', () => {
    expect(scratchCoin('small')).toBe('small')
    expect(scratchCoin('medium')).toBe('medium')
    expect(scratchCoin('huge')).toBe('large')
    expect(scratchCoin(undefined)).toBe('large')
    expect(scratchCoin('toString')).toBe('large')
    expect(SCRATCH_COIN.large).toBeGreaterThan(SCRATCH_COIN.medium)
    expect(SCRATCH_COIN.medium).toBeGreaterThan(SCRATCH_COIN.small)
  })

  it('keeps a mark smaller than the smallest coin, so any coin can uncover one in a pass', () => {
    expect(MARK_R).toBeLessThan(SCRATCH_COIN.small)
  })
})

describe('newTicket', () => {
  it('hides the asked number of marks, on the ticket and clear of each other', () => {
    const rand = seeded(7)
    for (let n = 0; n < 200; n++) {
      const ticket = newTicket(5, 3, rand)
      expect(ticket.marks).toHaveLength(5)
      for (const m of ticket.marks) {
        expect(m.x).toBeGreaterThanOrEqual(MARK_R)
        expect(m.x).toBeLessThanOrEqual(1 - MARK_R)
        expect(m.y).toBeGreaterThanOrEqual(MARK_R)
        expect(m.y).toBeLessThanOrEqual(SCRATCH_ASPECT - MARK_R)
      }
      ticket.marks.forEach((a, i) =>
        ticket.marks.slice(i + 1).forEach((b) => {
          expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(MARK_R * 2)
        }),
      )
      expect(isTicket(ticket)).toBe(true)
    }
  })

  it('gives a losing ticket exactly one cross, and a winning ticket none', () => {
    // The first draw decides the win: under 1 in 4 wins.
    const drawn = (first: number) => {
      const rest = seeded(3)
      let used = false
      return newTicket(3, 4, () => (used ? rest() : ((used = true), first)))
    }
    expect(drawn(0.2).bad).toBe(-1)
    const lost = drawn(0.3)
    expect(lost.bad).toBeGreaterThanOrEqual(0)
    expect(lost.bad).toBeLessThan(3)
  })

  it('wins about one time in the number asked, and every time at 1 in 1', () => {
    const rand = seeded(11)
    let wins = 0
    for (let n = 0; n < 6000; n++) if (newTicket(1, 3, rand).bad === -1) wins++
    expect(wins / 6000).toBeGreaterThan(0.31)
    expect(wins / 6000).toBeLessThan(0.36)
    for (let n = 0; n < 50; n++) expect(newTicket(2, 1, rand).bad).toBe(-1)
  })

  it('puts the cross on any of the marks', () => {
    const rand = seeded(5)
    const seen = new Set<number>()
    for (let n = 0; n < 300; n++) seen.add(newTicket(3, 50, rand).bad)
    expect([...seen].sort()).toEqual([-1, 0, 1, 2])
  })
})

describe('isTicket', () => {
  const ok: ScratchTicket = { marks: [{ x: 0.5, y: 0.7 }], bad: 0 }
  it('accepts a ticket and turns away anything else', () => {
    expect(isTicket(ok)).toBe(true)
    expect(isTicket({ ...ok, bad: -1 })).toBe(true)
    expect(isTicket(null)).toBe(false)
    expect(isTicket({ marks: [], bad: -1 })).toBe(false)
    expect(isTicket({ ...ok, bad: 1 })).toBe(false)
    expect(isTicket({ ...ok, bad: 0.5 })).toBe(false)
    expect(isTicket({ marks: [{ x: 2, y: 0.7 }], bad: 0 })).toBe(false)
    expect(isTicket({ marks: [{ x: 0.5, y: 'low' }], bad: 0 })).toBe(false)
    expect(isTicket({ marks: Array(6).fill({ x: 0.5, y: 0.7 }), bad: 0 })).toBe(false)
  })
})

describe('the coating', () => {
  it('is a grid of square cells', () => {
    expect(GRID_ROWS).toBe(GRID_COLS * SCRATCH_ASPECT)
    expect(newGrid()).toHaveLength(GRID_COLS * GRID_ROWS)
    expect(clearedShare(newGrid())).toBe(0)
  })

  it('clears the cells under the coin, and reports only the new ones', () => {
    const grid = newGrid()
    const first = stamp(grid, 0.5, 0.7)
    // About the coin's area in cells.
    const expected = Math.PI * SCRATCH_COIN.large * SCRATCH_COIN.large * GRID_COLS * GRID_COLS
    expect(first.length).toBeGreaterThan(expected * 0.85)
    expect(first.length).toBeLessThan(expected * 1.15)
    expect(first).toContain(cell(GRID_COLS * 0.5, GRID_COLS * 0.7))
    expect(first).not.toContain(cell(GRID_COLS * 0.6, GRID_COLS * 0.7))
    expect(stamp(grid, 0.5, 0.7)).toEqual([])
    // Next to it: only the part not already cleared.
    const second = stamp(grid, 0.55, 0.7)
    expect(second.length).toBeGreaterThan(0)
    expect(second.length).toBeLessThan(first.length)
  })

  it('clears less with a smaller coin', () => {
    const cleared = (r: number) => stamp(newGrid(), 0.5, 0.7, r).length
    expect(cleared(SCRATCH_COIN.medium)).toBeLessThan(cleared(SCRATCH_COIN.large))
    expect(cleared(SCRATCH_COIN.small)).toBeLessThan(cleared(SCRATCH_COIN.medium))
    // A stroke with the small coin is a narrow one.
    const grid = newGrid()
    stampLine(grid, [0.1, 0.3], [0.9, 0.3], SCRATCH_COIN.small)
    const col = GRID_COLS * 0.5
    expect(grid[cell(col, Math.floor(0.3 * GRID_COLS))]).toBe(1)
    expect(grid[cell(col, Math.floor((0.3 + SCRATCH_COIN.medium) * GRID_COLS))]).toBe(0)
  })

  it('takes a coin at the edge without going off the grid', () => {
    const grid = newGrid()
    expect(stamp(grid, 0, 0).length).toBeGreaterThan(0)
    expect(stamp(grid, 1, SCRATCH_ASPECT).length).toBeGreaterThan(0)
    expect(stamp(grid, 5, 5)).toEqual([])
  })

  it('scratches a stroke with no gaps in it', () => {
    const grid = newGrid()
    stampLine(grid, [0.1, 0.3], [0.9, 0.3])
    const row = Math.floor(0.3 * GRID_COLS)
    for (let col = GRID_COLS * 0.1; col < GRID_COLS * 0.9; col++) expect(grid[cell(col, row)]).toBe(1)
    // Well away from the stroke nothing is touched.
    expect(grid[cell(GRID_COLS * 0.5, row + GRID_COLS * 0.15)]).toBe(0)
  })

  it('survives being saved', () => {
    const grid = newGrid()
    stampLine(grid, [0.1, 0.2], [0.8, 1.1])
    const text = packGrid(grid)
    expect(typeof text).toBe('string')
    expect(unpackGrid(text)).toEqual(grid)
    expect(unpackGrid(packGrid(newGrid()))).toEqual(newGrid())
  })

  it('turns away a saved coating it cannot read', () => {
    expect(unpackGrid(undefined)).toBeNull()
    expect(unpackGrid('')).toBeNull()
    expect(unpackGrid('not base64 !!')).toBeNull()
    expect(unpackGrid(btoa('short'))).toBeNull()
  })
})

describe('finding marks', () => {
  const mark = { x: 0.5, y: 0.7 }

  it('finds a mark the coin has passed over', () => {
    const grid = newGrid()
    expect(markFound(grid, mark)).toBe(false)
    stamp(grid, 0.5, 0.7)
    expect(markFound(grid, mark)).toBe(true)
  })

  it('finds a mark with the smallest coin', () => {
    const grid = newGrid()
    stamp(grid, 0.5, 0.7, SCRATCH_COIN.small)
    expect(markFound(grid, mark)).toBe(true)
    // But not from a coin's width away.
    const other = newGrid()
    stamp(other, 0.5 + SCRATCH_COIN.small * 2, 0.7, SCRATCH_COIN.small)
    expect(markFound(other, mark)).toBe(false)
  })

  it('does not find a mark that is only clipped', () => {
    const grid = newGrid()
    // The coin's edge runs through the middle of the mark: half of it shows.
    stamp(grid, 0.5 + SCRATCH_COIN.large, 0.7)
    expect(markFound(grid, mark)).toBe(false)
    stamp(grid, 0.5, 0.7)
    expect(markFound(grid, mark)).toBe(true)
  })

  it('loses a ticket the moment its cross is found', () => {
    const ticket: ScratchTicket = { marks: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.5, y: 1 }], bad: 1 }
    const grid = newGrid()
    expect(ticketState(ticket, grid)).toEqual({ found: [false, false, false], outcome: null })
    stamp(grid, 0.2, 0.2)
    expect(ticketState(ticket, grid)).toEqual({ found: [true, false, false], outcome: null })
    stamp(grid, 0.8, 0.2)
    expect(ticketState(ticket, grid)).toEqual({ found: [true, true, false], outcome: 'loss' })
  })

  it('does not settle a losing ticket on its keys alone', () => {
    const ticket: ScratchTicket = { marks: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }], bad: 1 }
    const grid = newGrid()
    stamp(grid, 0.2, 0.2)
    expect(ticketState(ticket, grid).outcome).toBeNull()
  })

  it('wins a ticket only when every mark is found', () => {
    const ticket: ScratchTicket = { marks: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }], bad: -1 }
    const grid = newGrid()
    stamp(grid, 0.2, 0.2)
    expect(ticketState(ticket, grid).outcome).toBeNull()
    stamp(grid, 0.8, 0.2)
    expect(ticketState(ticket, grid)).toEqual({ found: [true, true], outcome: 'win' })
  })
})

describe('the coin', () => {
  it('moves toward the pointer by no more than it is allowed', () => {
    expect(chase([0, 0], [1, 0], 0.25)).toEqual([0.25, 0])
    expect(chase([0, 0], [0.3, 0.4], 0.25)).toEqual([0.15, 0.2])
    // Close enough: it arrives.
    expect(chase([0, 0], [0.1, 0], 0.25)).toEqual([0.1, 0])
    expect(chase([0.4, 0.4], [0.4, 0.4], 0.25)).toEqual([0.4, 0.4])
    expect(chase([0, 0], [1, 0], 0)).toEqual([0, 0])
  })

  it('stays on the ticket', () => {
    expect(onTicket([-0.2, 0.5])).toEqual([0, 0.5])
    expect(onTicket([1.4, 2])).toEqual([1, SCRATCH_ASPECT])
    expect(onTicket([0.3, 0.9])).toEqual([0.3, 0.9])
  })
})

describe('the estimate', () => {
  const draft = { minWins: 3, maxWins: 3, oneIn: 3, marks: 1, speed: 'none' as const }

  it('expects as many tickets as the odds call for', () => {
    expect(scratchEstimate(draft)).toMatchObject({ oneIn: 3, minTickets: 9, maxTickets: 9 })
    expect(scratchEstimate({ ...draft, minWins: 2, maxWins: 5, oneIn: 10 })).toMatchObject({
      minTickets: 20,
      maxTickets: 50,
    })
  })

  it('takes longer with a slower coin, and with more marks to find', () => {
    const ms = (over: Partial<typeof draft> & { speed?: 'none' | 'steady' | 'slow' | 'crawl' }) =>
      scratchEstimate({ ...draft, ...over }).minMs
    expect(ms({ speed: 'steady' })).toBeGreaterThan(ms({}))
    expect(ms({ speed: 'slow' })).toBeGreaterThan(ms({ speed: 'steady' }))
    expect(ms({ speed: 'crawl' })).toBeGreaterThan(ms({ speed: 'slow' }))
    expect(ms({ marks: 4 })).toBeGreaterThan(ms({}))
  })

  it('takes longer with a smaller coin, at any speed', () => {
    const ms = (coin: 'large' | 'medium' | 'small', speed: 'none' | 'slow' = 'none') =>
      scratchEstimate({ ...draft, coin, speed }).minMs
    expect(ms('large')).toBe(scratchEstimate(draft).minMs)
    expect(ms('medium')).toBeGreaterThan(ms('large'))
    expect(ms('small')).toBeGreaterThan(ms('medium'))
    expect(ms('small', 'slow')).toBeGreaterThan(ms('large', 'slow'))
  })

  it('counts the time a winning ticket is shown for', () => {
    // One win in each: with more losing tickets between, the win's share stays the same.
    const sure = scratchEstimate({ ...draft, minWins: 1, maxWins: 1, oneIn: 1 }).minMs
    const twice = scratchEstimate({ ...draft, minWins: 2, maxWins: 2, oneIn: 1 }).minMs
    expect(twice).toBe(sure * 2)
    expect(sure).toBeGreaterThan(SCRATCH_WIN_MS + SCRATCH_SHOWCASE_MS)
  })

  it('says it in a line', () => {
    expect(describeScratch(draft)).toBe('1 ticket in 3 wins. Expect about 9 tickets (71 sec).')
    expect(describeScratch({ ...draft, minWins: 2, maxWins: 5, oneIn: 10 })).toBe(
      '1 ticket in 10 wins. Expect about 20–50 tickets (2 min to 5 min).',
    )
    expect(describeScratch({ ...draft, oneIn: 1 })).toBe('Every ticket wins: 3 tickets (about 35 sec).')
    expect(describeScratch({ ...draft, minWins: 1, maxWins: 1, oneIn: 1 })).toBe(
      'Every ticket wins: 1 ticket (about 12 sec).',
    )
  })

  it('sums a task up for the flow builder and the session log', () => {
    expect(scratchSummary('3 wins', { oneIn: 3, marks: 1, speed: 'none' })).toBe('3 wins · 1 in 3 · 1 mark')
    expect(scratchSummary('1–4 wins', { oneIn: 1, marks: 3, speed: 'crawl' })).toBe(
      '1–4 wins · every ticket wins · 3 marks · very slow coin',
    )
    expect(scratchSummary('3 wins', { oneIn: 3, marks: 1, speed: 'none', coin: 'large' })).toBe(
      '3 wins · 1 in 3 · 1 mark',
    )
    expect(scratchSummary('3 wins', { oneIn: 3, marks: 1, speed: 'none', coin: 'small' })).toBe(
      '3 wins · 1 in 3 · 1 mark · small coin',
    )
    expect(scratchSummary('3 wins', { oneIn: 3, marks: 2, speed: 'slow', coin: 'medium' })).toBe(
      '3 wins · 1 in 3 · 2 marks · medium, slow coin',
    )
  })
})
