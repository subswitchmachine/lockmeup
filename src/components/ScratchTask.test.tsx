// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SCRATCH_SHOWCASE_MS,
  SCRATCH_WIN_MS,
  newGrid,
  newTicket,
  packGrid,
  stamp,
  unpackGrid,
  type ScratchTicket,
} from '../lib/scratch'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { ScratchTask } from './ScratchTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The tickets are the only randomness in the task, so each test supplies its own.
vi.mock('../lib/scratch', async (original) => ({
  ...(await original<typeof import('../lib/scratch')>()),
  newTicket: vi.fn(),
}))

// The test image ids are not in the registry: give each a URL of its own.
vi.mock('../lib/puzzleImages', async (original) => ({
  ...(await original<typeof import('../lib/puzzleImages')>()),
  imageUrl: (id: string) => `/img/${id}`,
}))

/** The ticket on screen: 100 wide and 140 tall, at the page's corner. */
const BOX = { left: 0, top: 0, width: 100, height: 140, right: 100, bottom: 140, x: 0, y: 0 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue(BOX as DOMRect)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(newTicket).mockReset()
  cleanup()
})

const A = { x: 0.2, y: 0.2 }
const B = { x: 0.8, y: 0.2 }
const C = { x: 0.5, y: 1.1 }
/** One key: a winning ticket. */
const WIN: ScratchTicket = { marks: [A], bad: -1 }
/** One cross: a losing ticket. */
const LOSS: ScratchTicket = { marks: [A], bad: 0 }

/** Mounts the task; `tickets` are dealt in order. */
const mount = (tickets: ScratchTicket[], props: Partial<Parameters<typeof ScratchTask>[0]> = {}) => {
  const queue = vi.mocked(newTicket)
  tickets.forEach((t) => queue.mockReturnValueOnce(t))
  queue.mockReturnValue(tickets[tickets.length - 1])
  return render(
    <ScratchTask
      imageIds={['a', 'b', 'c']}
      wins={3}
      marks={1}
      oneIn={3}
      speed="none"
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )
}

const coating = () => document.querySelector('.scratch-coating')!
/** A pointer event at a spot on the ticket, in ticket widths. */
const at = (p: { x: number; y: number }, pointerId = 1) => ({
  pointerId,
  pointerType: 'touch',
  button: 0,
  clientX: p.x * 100,
  clientY: p.y * 100,
})
const down = (p: { x: number; y: number }, id = 1) => fireEvent.pointerDown(coating(), at(p, id))
const move = (p: { x: number; y: number }, id = 1) => fireEvent.pointerMove(coating(), at(p, id))
const up = (p: { x: number; y: number }, id = 1) => fireEvent.pointerUp(coating(), at(p, id))
/** Scratches with the coin set down on one spot. */
const dab = (p: { x: number; y: number }) => {
  down(p)
  up(p)
}
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
// Lets a resolved load or save reach the component.
const flush = () => act(async () => undefined)
/** Wait out a win being shown: the ticket's hold, then its image. */
const sitThrough = () => advance(SCRATCH_WIN_MS + SCRATCH_SHOWCASE_MS)
const showcase = () => document.querySelector('.scratch-showcase')
const status = () => screen.getByRole('status').textContent
const marks = () => [...document.querySelectorAll('.scratch-mark')]
const found = () => marks().map((m) => m.classList.contains('found'))
const nextButton = () => screen.getByRole('button', { name: 'Next ticket' })
const canNext = () => nextButton().getAttribute('aria-disabled') !== 'true'

describe('ScratchTask', () => {
  it('opens on a ticket under its coating', () => {
    mount([WIN])
    expect(status()).toBe('Scratch to find the mark')
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    expect(screen.getByText('0 tickets')).toBeTruthy()
    expect(marks()).toHaveLength(1)
    expect(found()).toEqual([false])
    expect(coating().classList.contains('gone')).toBe(false)
    expect(canNext()).toBe(false)
  })

  it('wins a ticket when its key is found', () => {
    mount([WIN])
    dab(A)
    expect(status()).toBe('A key. Winner!')
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    expect(screen.getByText('1 ticket')).toBeTruthy()
    expect(found()).toEqual([true])
    // The rest of the coating lifts off.
    expect(coating().classList.contains('gone')).toBe(true)
    expect(document.querySelector('.scratch-ticket')!.classList.contains('win')).toBe(true)
    sitThrough()
    expect(canNext()).toBe(true)
  })

  it('shows a winning ticket’s image large, after the ticket has been seen', () => {
    mount([WIN])
    dab(A)
    // First the ticket itself, coating off and key lit.
    expect(showcase()).toBeNull()
    advance(SCRATCH_WIN_MS - 1)
    expect(showcase()).toBeNull()
    advance(1)
    expect(showcase()!.querySelector('.scratch-showcase-title')!.textContent).toBe('Winner!')
    expect(showcase()!.querySelector('img')!.getAttribute('src')).toBe('/img/a')
    advance(SCRATCH_SHOWCASE_MS - 1)
    expect(showcase()).toBeTruthy()
    advance(1)
    expect(showcase()).toBeNull()
    // The ticket is still there underneath, and the next can be taken.
    expect(status()).toBe('A key. Winner!')
    expect(canNext()).toBe(true)
  })

  it('does not let a win being shown be cut short', () => {
    mount([WIN, LOSS])
    dab(A)
    expect(canNext()).toBe(false)
    fireEvent.click(nextButton())
    fireEvent.keyDown(window, { code: 'Space' })
    advance(SCRATCH_WIN_MS)
    fireEvent.click(showcase()!)
    fireEvent.click(nextButton())
    fireEvent.keyDown(window, { code: 'Space' })
    advance(SCRATCH_SHOWCASE_MS - 1)
    expect(showcase()).toBeTruthy()
    expect(newTicket).toHaveBeenCalledTimes(1)
    advance(1)
    fireEvent.click(nextButton())
    expect(newTicket).toHaveBeenCalledTimes(2)
    expect(status()).toBe('Scratch to find the mark')
  })

  it('shows the image of the ticket that won, not the first', () => {
    mount([LOSS, WIN])
    dab(A)
    fireEvent.click(nextButton())
    dab(A)
    advance(SCRATCH_WIN_MS)
    expect(showcase()!.querySelector('img')!.getAttribute('src')).toBe('/img/b')
  })

  it('skips the large image when there are no images', () => {
    mount([WIN], { imageIds: [] })
    dab(A)
    expect(canNext()).toBe(false)
    advance(SCRATCH_WIN_MS)
    expect(showcase()).toBeNull()
    expect(canNext()).toBe(true)
  })

  it('loses a ticket when its cross is found', () => {
    mount([LOSS])
    dab(A)
    expect(status()).toBe('A cross. No win')
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
    expect(screen.getByText('1 ticket')).toBeTruthy()
    expect(marks()[0].classList.contains('bad')).toBe(true)
    // The stylesheet blurs a lost ticket's image off this class.
    expect(document.querySelector('.scratch-ticket')!.classList.contains('loss')).toBe(true)
    expect(coating().classList.contains('gone')).toBe(true)
    // Nothing is shown large, and the next ticket is there at once.
    advance(SCRATCH_WIN_MS)
    expect(showcase()).toBeNull()
    expect(canNext()).toBe(true)
  })

  it('does not mark the cross as one until it is found', () => {
    mount([{ marks: [A, B], bad: 1 }], { marks: 2 })
    expect(document.querySelector('.scratch-mark.bad')).toBeNull()
    dab(A)
    expect(document.querySelector('.scratch-mark.bad')).toBeNull()
  })

  it('finds nothing where there is no mark', () => {
    mount([WIN])
    dab(C)
    dab(B)
    expect(status()).toBe('Scratch to find the mark')
    expect(found()).toEqual([false])
  })

  it('scratches along a drag, not just where it starts and ends', () => {
    // The key lies halfway along the stroke.
    mount([{ marks: [{ x: 0.5, y: 0.2 }], bad: -1 }])
    down(A)
    expect(found()).toEqual([false])
    move(B)
    expect(found()).toEqual([true])
    expect(status()).toBe('A key. Winner!')
  })

  it('scratches a narrower strip with a smaller coin', () => {
    // The key lies a little to one side of the stroke: under the large coin, clear of the small one.
    const beside = { marks: [{ x: 0.5, y: 0.24 }], bad: -1 }
    mount([beside], { coin: 'small' })
    down(A)
    move(B)
    expect(found()).toEqual([false])
    cleanup()
    mount([beside], { coin: 'large' })
    down(A)
    move(B)
    expect(found()).toEqual([true])
  })

  it('sizes the coin and the marks from the settings', () => {
    mount([WIN], { coin: 'medium', speed: 'slow' })
    const ticket = document.querySelector<HTMLElement>('.scratch-ticket')!
    expect(ticket.style.getPropertyValue('--scratch-coin')).toBe('9%')
    expect(ticket.style.getPropertyValue('--scratch-mark')).toBe('3.75%')
  })

  it('scratches with the large coin when no size was given', () => {
    mount([{ marks: [{ x: 0.5, y: 0.24 }], bad: -1 }], { coin: undefined })
    down(A)
    move(B)
    expect(found()).toEqual([true])
  })

  it('needs every key of a winning ticket', () => {
    mount([{ marks: [A, B, C], bad: -1 }], { marks: 3 })
    expect(status()).toBe('Scratch to find all 3 marks')
    dab(A)
    expect(status()).toBe('1 of 3 keys found')
    dab(C)
    expect(status()).toBe('2 of 3 keys found')
    expect(canNext()).toBe(false)
    dab(B)
    expect(status()).toBe('All 3 keys. Winner!')
    expect(found()).toEqual([true, true, true])
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
  })

  it('keeps a losing ticket going until its one cross turns up', () => {
    mount([{ marks: [A, B, C], bad: 2 }], { marks: 3 })
    dab(A)
    dab(B)
    // Two keys, but the third mark is still to come.
    expect(status()).toBe('2 of 3 keys found')
    expect(canNext()).toBe(false)
    dab(C)
    expect(status()).toBe('A cross. No win')
    expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
  })

  it('ends a losing ticket at the cross, with keys still hidden', () => {
    mount([{ marks: [A, B, C], bad: 0 }], { marks: 3 })
    dab(A)
    expect(status()).toBe('A cross. No win')
    expect(found()).toEqual([true, false, false])
    expect(canNext()).toBe(true)
  })

  it('takes no more scratching once a ticket is settled', () => {
    mount([{ marks: [A, B, C], bad: 0 }], { marks: 3 })
    dab(A)
    dab(B)
    expect(found()).toEqual([true, false, false])
  })

  it('scratches with one pointer at a time', () => {
    mount([{ marks: [A, B], bad: -1 }], { marks: 2 })
    down(C, 1)
    // A second finger does nothing while the first is down.
    down(A, 2)
    move(B, 2)
    up(B, 2)
    expect(found()).toEqual([false, false])
    up(C, 1)
    down(A, 2)
    expect(found()).toEqual([true, false])
  })

  it('ends a stroke that runs off the ticket, so the next one can start', () => {
    mount([{ marks: [A, B], bad: -1 }], { marks: 2 })
    down(C, 1)
    fireEvent.pointerLeave(coating(), at(C, 1))
    // The first pointer never reported lifting; a new one still scratches.
    down(A, 2)
    expect(found()).toEqual([true, false])
  })

  it('deals the next ticket on request, and not before the last is settled', () => {
    const { container } = mount([LOSS, WIN])
    fireEvent.click(nextButton())
    expect(newTicket).toHaveBeenCalledTimes(1)
    dab(A)
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/img/a')
    fireEvent.click(nextButton())
    expect(newTicket).toHaveBeenCalledTimes(2)
    expect(status()).toBe('Scratch to find the mark')
    expect(screen.getByText('1 ticket')).toBeTruthy()
    expect(found()).toEqual([false])
    expect(coating().classList.contains('gone')).toBe(false)
    // The next image in turn.
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/img/b')
    dab(A)
    expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    expect(screen.getByText('2 tickets')).toBeTruthy()
  })

  it('takes the next ticket on Space, but not while the key is held', () => {
    mount([LOSS, WIN])
    fireEvent.keyDown(window, { code: 'Space' })
    expect(newTicket).toHaveBeenCalledTimes(1)
    dab(A)
    fireEvent.keyDown(window, { code: 'Space', repeat: true })
    expect(newTicket).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window, { code: 'Space' })
    expect(newTicket).toHaveBeenCalledTimes(2)
    expect(screen.getByText('1 ticket')).toBeTruthy()
  })

  it('asks for tickets with the marks and odds it was given', () => {
    mount([LOSS], { marks: 4, oneIn: 10 })
    expect(newTicket).toHaveBeenLastCalledWith(4, 10)
    dab(A)
    fireEvent.click(nextButton())
    expect(newTicket).toHaveBeenLastCalledWith(4, 10)
  })

  it('finishes after the last win and reports the tickets scratched', () => {
    const onComplete = vi.fn()
    mount([LOSS, WIN], { wins: 1, onComplete })
    dab(A)
    fireEvent.click(nextButton())
    dab(A)
    // The winning ticket stays up, then its image, with nothing more to deal.
    expect(canNext()).toBe(false)
    fireEvent.click(nextButton())
    advance(SCRATCH_WIN_MS)
    expect(showcase()).toBeTruthy()
    advance(SCRATCH_SHOWCASE_MS - 1)
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull()
    advance(1)
    expect(showcase()).toBeNull()
    expect(screen.getByText('A winning ticket')).toBeTruthy()
    expect(screen.getByText('It took 2 tickets.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(onComplete).toHaveBeenCalledWith(2, null)
  })

  it('hides how many wins are needed when asked to', () => {
    mount([WIN], { hideTarget: true })
    expect(screen.getByText('Wins 0')).toBeTruthy()
    expect(screen.queryByText(/\/ 3/)).toBeNull()
  })

  describe('with a speed limit', () => {
    // "steady" is one ticket width a second: A to B is 0.6 of a width.
    it('sets the coin down at the first touch, then makes it travel', () => {
      mount([{ marks: [B], bad: -1 }], { speed: 'steady' })
      down(A)
      move(B)
      advance(300)
      expect(found()).toEqual([false])
      advance(500)
      expect(found()).toEqual([true])
    })

    it('goes no faster for a fast finger', () => {
      mount([{ marks: [B, C], bad: -1 }], { marks: 2, speed: 'steady' })
      down(A)
      // The finger races over both marks and back within a tenth of a second.
      move(B)
      advance(30)
      move(C)
      advance(30)
      move(A)
      advance(40)
      expect(found()).toEqual([false, false])
    })

    it('does not jump to wherever the ticket is tapped', () => {
      mount([{ marks: [B], bad: -1 }], { speed: 'steady' })
      dab(A)
      // A tap on the mark: the coin sets off from where it lay, and the tap ends.
      down(B)
      advance(50)
      up(B)
      advance(2000)
      expect(found()).toEqual([false])
      // Held down, it gets there.
      down(B)
      advance(700)
      expect(found()).toEqual([true])
    })

    it('stops when the finger lifts', () => {
      mount([{ marks: [B], bad: -1 }], { speed: 'steady' })
      down(A)
      move(B)
      advance(200)
      up(B)
      advance(5000)
      expect(found()).toEqual([false])
    })

    it('is slower still on the slower settings', () => {
      mount([{ marks: [B], bad: -1 }], { speed: 'crawl' })
      down(A)
      move(B)
      // A quarter of a width a second: 0.6 of a width takes over two seconds.
      advance(2000)
      expect(found()).toEqual([false])
      advance(700)
      expect(found()).toEqual([true])
    })
  })

  describe('saved progress', () => {
    const saved = (over: Record<string, unknown> = {}) => ({
      won: 1,
      tickets: 4,
      ticket: { marks: [A, B], bad: 1 },
      grid: packGrid(newGrid()),
      wallStart: 400_000,
      ...over,
    })
    /** A coating scratched at the given spots, as it is saved. */
    const scratchedAt = (...spots: { x: number; y: number }[]) => {
      const grid = newGrid()
      spots.forEach((p) => stamp(grid, p.x, p.y))
      return packGrid(grid)
    }
    const lastSave = () => vi.mocked(saveTaskProgress).mock.lastCall![1] as Record<string, unknown>

    it('does not touch the store without a persist key', async () => {
      mount([WIN])
      await flush()
      dab(A)
      await flush()
      expect(loadTaskProgress).not.toHaveBeenCalled()
      expect(saveTaskProgress).not.toHaveBeenCalled()
    })

    it('saves the first ticket before it is shown', async () => {
      let saveDone: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockReturnValue(new Promise((r) => (saveDone = () => r(undefined))))
      const { container } = mount([LOSS], { persistKey: '5:0' })
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledWith('5:0', {
        won: 0,
        tickets: 0,
        ticket: LOSS,
        grid: packGrid(newGrid()),
        wallStart: expect.any(Number),
      })
      // Not on the page yet, and not to be scratched.
      expect(marks()).toHaveLength(0)
      expect(container.querySelector('img')).toBeNull()
      dab(A)
      expect(status()).toBe('Scratch to find the mark')
      saveDone()
      await flush()
      expect(marks()).toHaveLength(1)
      dab(A)
      expect(status()).toBe('A cross. No win')
    })

    it('saves what was scratched off when a stroke ends', async () => {
      mount([{ marks: [A, B], bad: -1 }], { persistKey: '5:0', marks: 2 })
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      down(C)
      move(A)
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      up(A)
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledTimes(2)
      const grid = unpackGrid(lastSave().grid)!
      expect(grid.some((cell) => cell === 1)).toBe(true)
      // A stroke that scratched nothing new is not worth a save.
      dab(A)
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledTimes(2)
    })

    it('saves a ticket the moment it is settled', async () => {
      mount([WIN], { persistKey: '5:0' })
      await flush()
      down(A)
      await flush()
      expect(saveTaskProgress).toHaveBeenCalledTimes(2)
      // The ticket on the table is not yet in the score: it is counted from the coating.
      expect(lastSave()).toMatchObject({ won: 0, tickets: 0, ticket: WIN })
    })

    it('saves the next ticket before it is shown, with the last one counted', async () => {
      mount([WIN, LOSS], { persistKey: '5:0' })
      await flush()
      dab(A)
      await flush()
      sitThrough()
      let saveDone: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockReturnValue(new Promise((r) => (saveDone = () => r(undefined))))
      fireEvent.click(nextButton())
      await flush()
      expect(lastSave()).toEqual({
        won: 1,
        tickets: 1,
        ticket: LOSS,
        grid: packGrid(newGrid()),
        wallStart: expect.any(Number),
      })
      // Still the old ticket until the new one is on record.
      expect(status()).toBe('A key. Winner!')
      saveDone()
      await flush()
      expect(status()).toBe('Scratch to find the mark')
      expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
    })

    it('brings back the same ticket with what was scratched off it', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue(saved({ grid: scratchedAt(A) }))
      mount([WIN], { persistKey: '5:0', marks: 2 })
      await flush()
      expect(loadTaskProgress).toHaveBeenCalledWith('5:0')
      expect(found()).toEqual([true, false])
      expect(status()).toBe('1 of 2 keys found')
      expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
      expect(screen.getByText('4 tickets')).toBeTruthy()
      // Nothing new was put on record over it.
      expect(saveTaskProgress).not.toHaveBeenCalled()
      // The cross is where it was before the reload.
      dab(B)
      expect(status()).toBe('A cross. No win')
    })

    it('brings back a settled ticket and counts it once', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue(
        saved({ ticket: { marks: [A, B], bad: -1 }, grid: scratchedAt(A, B) }),
      )
      mount([LOSS], { persistKey: '5:0', marks: 2 })
      await flush()
      expect(status()).toBe('All 2 keys. Winner!')
      expect(screen.getByText('Wins 2 / 3')).toBeTruthy()
      expect(screen.getByText('5 tickets')).toBeTruthy()
      expect(coating().classList.contains('gone')).toBe(true)
      // A win from before the reload is left as it stood: it is not shown again.
      sitThrough()
      expect(showcase()).toBeNull()
      cleanup()
      mount([LOSS], { persistKey: '5:0', marks: 2 })
      await flush()
      // And the next ticket is there at once.
      fireEvent.click(nextButton())
      await flush()
      expect(lastSave()).toMatchObject({ won: 2, tickets: 5, ticket: LOSS })
    })

    it('goes straight to the proceed panel when the last win was already in', async () => {
      const onComplete = vi.fn()
      vi.setSystemTime(1_000_000)
      vi.mocked(loadTaskProgress).mockResolvedValue(
        saved({ won: 2, tickets: 30, ticket: WIN, grid: scratchedAt(A) }),
      )
      mount([LOSS], { persistKey: '5:0', onComplete })
      await flush()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      // Timed from the saved start, across the reload.
      expect(onComplete).toHaveBeenCalledWith(31, 600_000)
      expect(clearTaskProgress).toHaveBeenCalledWith('5:0')
    })

    it('ends at once when the saved score already meets the target', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue(saved({ won: 5 }))
      mount([WIN], { persistKey: '5:0' })
      await flush()
      expect(screen.getByText('All winning tickets found')).toBeTruthy()
    })

    it('keeps the saved start in every save', async () => {
      vi.setSystemTime(1_000_000)
      vi.mocked(loadTaskProgress).mockResolvedValue(saved())
      mount([WIN], { persistKey: '5:0', marks: 2 })
      await flush()
      dab(A)
      await flush()
      expect(lastSave()).toMatchObject({ wallStart: 400_000 })
    })

    it('puts the coating back whole when the saved one cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue(saved({ grid: 'garbage' }))
      mount([WIN], { persistKey: '5:0', marks: 2 })
      await flush()
      // The same ticket, nothing found.
      expect(found()).toEqual([false, false])
      expect(screen.getByText('4 tickets')).toBeTruthy()
    })

    it('starts a new game when the saved one is unreadable', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 2, tickets: 3, ticket: { marks: 'none' } })
      mount([WIN], { persistKey: '5:0' })
      await flush()
      expect(screen.getByText('Wins 0 / 3')).toBeTruthy()
      expect(lastSave()).toMatchObject({ won: 0, tickets: 0, ticket: WIN })
      dab(A)
      expect(status()).toBe('A key. Winner!')
    })

    it('still works when the store cannot be read or written', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no IndexedDB'))
      vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no IndexedDB'))
      mount([WIN, WIN], { persistKey: '5:0' })
      await flush()
      dab(A)
      await flush()
      expect(screen.getByText('Wins 1 / 3')).toBeTruthy()
      sitThrough()
      fireEvent.click(nextButton())
      await flush()
      expect(status()).toBe('Scratch to find the mark')
      dab(A)
      expect(screen.getByText('Wins 2 / 3')).toBeTruthy()
    })
  })
})
