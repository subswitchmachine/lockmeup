// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { dig, firstPlay, newBoard, toggleFlag, type MinesBoard, type MinesPlay } from '../lib/mines'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { MinesTask } from './MinesTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The boards are the only randomness in the task, so each test supplies its own.
vi.mock('../lib/mines', async (original) => ({
  ...(await original<typeof import('../lib/mines')>()),
  newBoard: vi.fn(),
}))

// The test image ids are not in the registry: give each a URL of its own.
vi.mock('../lib/puzzleImages', async (original) => ({
  ...(await original<typeof import('../lib/puzzleImages')>()),
  imageUrl: (id: string) => `/img/${id}`,
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(newBoard).mockReset()
  cleanup()
})

/**
 * Five by five, with a wall of mines down column 4 that stops short of the
 * bottom row. Squares are numbered along the rows.
 *
 *    . . . M .      0  1  2  3  4
 *    . . . M .      5  6  7  8  9
 *    . . . M .     10 11 12 13 14
 *    . . . M .     15 16 17 18 19
 *    . . . . .     20 21 22 23 24
 *
 * Dealt from square 5, columns 1 to 3 are open. The six safe squares left
 * (`REST`) each show a number, so each opens on its own.
 */
const GAP: MinesBoard = { cols: 5, rows: 5, mines: [3, 8, 13, 18], start: 5 }
const REST = [23, 4, 9, 14, 19, 24]
/** The same board the other way up, to tell a second board from the first. */
const GAP2: MinesBoard = { cols: 5, rows: 5, mines: [6, 11, 16, 21], start: 9 }

/** Mounts the task; `boards` are dealt in order. */
const mount = (boards: MinesBoard[], props: Partial<Parameters<typeof MinesTask>[0]> = {}) => {
  const queue = vi.mocked(newBoard)
  boards.forEach((b) => queue.mockReturnValueOnce(b))
  queue.mockReturnValue(boards[boards.length - 1])
  return render(
    <MinesTask
      imageIds={['a', 'b', 'c']}
      boards={2}
      cols={5}
      rows={5}
      mines={4}
      lives={0}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )
}

/** Lets the saved game load, and a save land. */
const settle = () => act(async () => undefined)

const cells = () => [...document.querySelectorAll<HTMLButtonElement>('.mines-cell')]
const cell = (i: number) => cells()[i]
/** What a square reads as: "covered", "flagged", "2", "empty", "mine", "mine hit". */
const reads = (i: number) => cell(i).getAttribute('aria-label')!.split(': ')[1]
const tap = (i: number) => fireEvent.click(cell(i))
const rightClick = (i: number) => fireEvent.contextMenu(cell(i))
const status = () => screen.getByRole('status').textContent
const flagMode = () => fireEvent.click(screen.getByRole('button', { name: 'Flag' }))
const openMode = () => fireEvent.click(screen.getByRole('button', { name: 'Open' }))
const board = () => document.querySelector('.mines-board')!

describe('MinesTask', () => {
  it('deals a board with its starting area open', () => {
    mount([GAP])
    expect(cells()).toHaveLength(25)
    expect(cells().filter((c) => c.classList.contains('open'))).toHaveLength(15)
    expect(reads(0)).toBe('empty')
    expect(reads(12)).toBe('3')
    expect(reads(3)).toBe('covered')
    expect(cell(12).textContent).toBe('3')
    expect(cell(12).getAttribute('aria-label')).toBe('Row 3, column 3: 3')
    expect(status()).toBe('Open every square that has no mine')
    expect(screen.getByText('Boards 0 / 2')).toBeTruthy()
    expect(screen.getByText('4 mines left')).toBeTruthy()
    expect(board().querySelector('img')!.getAttribute('src')).toBe('/img/a')
  })

  it('asks the store for a board of the size and mines it was given', () => {
    mount([GAP], { cols: 8, rows: 11, mines: 14 })
    expect(newBoard).toHaveBeenCalledWith(8, 11, 14)
  })

  it('hides how many boards are needed when told to', () => {
    mount([GAP], { hideTarget: true })
    expect(screen.getByText('Boards 0')).toBeTruthy()
  })

  it('opens a square that is tapped', () => {
    mount([GAP])
    tap(23)
    expect(reads(23)).toBe('1')
    expect(cell(23).classList.contains('n1')).toBe(true)
    expect(reads(24)).toBe('covered')
  })

  it('flags a square in flag mode, and takes the flag off again', () => {
    mount([GAP])
    flagMode()
    expect(screen.getByRole('button', { name: 'Flag' }).getAttribute('aria-pressed')).toBe('true')
    tap(3)
    expect(reads(3)).toBe('flagged')
    expect(screen.getByText('3 mines left')).toBeTruthy()
    tap(3)
    expect(reads(3)).toBe('covered')
    expect(screen.getByText('4 mines left')).toBeTruthy()
  })

  it('flags a square on a right click, whatever the mode', () => {
    mount([GAP])
    rightClick(3)
    expect(reads(3)).toBe('flagged')
    rightClick(3)
    expect(reads(3)).toBe('covered')
    // An open square can't be flagged.
    rightClick(0)
    expect(reads(0)).toBe('empty')
  })

  it('keeps a flagged square shut when it is tapped', () => {
    mount([GAP])
    rightClick(3)
    tap(3)
    expect(reads(3)).toBe('flagged')
    expect(status()).toBe('Open every square that has no mine')
  })

  it('opens the squares round a number once its mines are flagged', () => {
    mount([GAP])
    // Square 22 shows 1. Until a square is flagged a tap on it does nothing.
    tap(22)
    expect(reads(23)).toBe('covered')
    rightClick(18)
    tap(22)
    expect(reads(23)).toBe('1')
    // Still in flag mode a tap on a number opens round it.
    flagMode()
    rightClick(3)
    rightClick(8)
    tap(2)
    expect(status()).toBe('Open every square that has no mine')
  })

  it('loses the board when a mine is hit, and shows where the rest were', () => {
    mount([GAP])
    rightClick(8)
    rightClick(24)
    tap(13)
    expect(status()).toBe('Mine hit. Board lost')
    expect(board().classList.contains('loss')).toBe(true)
    expect(reads(13)).toBe('mine hit')
    expect(reads(3)).toBe('mine')
    expect(reads(18)).toBe('mine')
    expect(reads(8)).toBe('flagged')
    expect(reads(24)).toBe('wrong flag')
    expect(reads(23)).toBe('covered')
    expect(screen.getByText('Boards 0 / 2')).toBeTruthy()
    expect(screen.queryByText(/mines left/)).toBeNull()
    // The board is settled: nothing more opens.
    tap(23)
    rightClick(23)
    expect(reads(23)).toBe('covered')
    expect(screen.queryByRole('button', { name: 'Flag' })).toBeNull()
  })

  it('deals a new board after a lost one, on the next image', async () => {
    mount([GAP, GAP2])
    tap(3)
    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    await settle()
    expect(status()).toBe('Open every square that has no mine')
    // The second board's mines are down column 2: its right side is open.
    expect(reads(9)).toBe('empty')
    expect(reads(6)).toBe('covered')
    expect(board().querySelector('img')!.getAttribute('src')).toBe('/img/b')
    expect(screen.getByText('Boards 0 / 2')).toBeTruthy()
  })

  it('lets a board survive the mines it was set to', () => {
    mount([GAP], { lives: 2 })
    expect(status()).toBe('Open every safe square. This board survives 2 mines')
    tap(3)
    expect(reads(3)).toBe('mine hit')
    expect(status()).toBe('Mine hit. This board survives 1 more')
    expect(screen.getByText('3 mines left')).toBeTruthy()
    tap(8)
    expect(status()).toBe('Mine hit. The next one loses the board')
    tap(23)
    expect(reads(23)).toBe('1')
    tap(13)
    expect(status()).toBe('Mine hit. Board lost')
  })

  it('counts a mine that was hit toward the number next to it', () => {
    mount([GAP], { lives: 1 })
    tap(18)
    tap(22)
    expect(reads(23)).toBe('1')
  })

  it('clears a board once every safe square is open, and goes on to the next', async () => {
    mount([GAP, GAP2])
    REST.forEach(tap)
    expect(status()).toBe('Board cleared!')
    expect(board().classList.contains('win')).toBe(true)
    expect(screen.getByText('Boards 1 / 2')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Next board' }))
    await settle()
    expect(status()).toBe('Open every square that has no mine')
    expect(board().classList.contains('win')).toBe(false)
    expect(screen.getByText('Boards 1 / 2')).toBeTruthy()
    expect(board().querySelector('img')!.getAttribute('src')).toBe('/img/b')
  })

  it('goes back to opening squares on a new board', async () => {
    mount([GAP, GAP2])
    flagMode()
    tap(3)
    openMode()
    tap(8)
    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    await settle()
    expect(screen.getByRole('button', { name: 'Open' }).getAttribute('aria-pressed')).toBe('true')
    expect(cells().filter((c) => c.classList.contains('flag'))).toHaveLength(0)
  })

  it('ends once the last board is cleared, with the mines hit along the way', async () => {
    const onComplete = vi.fn()
    mount([GAP, GAP2], { boards: 1, lives: 1, onComplete })
    tap(3)
    tap(8)
    fireEvent.click(screen.getByRole('button', { name: 'New board' }))
    await settle()
    // The second board: mines down column 2, the left column still to open.
    tap(6)
    ;[0, 5, 10, 15, 20, 1].forEach(tap)
    expect(status()).toBe('Board cleared!')
    expect(screen.queryByRole('button', { name: 'Next board' })).toBeNull()
    expect(onComplete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Two on the first board, one on the second. No saved start to time from.
    expect(onComplete).toHaveBeenCalledWith(3, null)
  })

  describe('with a key to save under', () => {
    const KEY = '0:0'
    const saved = () => vi.mocked(saveTaskProgress).mock.calls.map((c) => c[1] as Record<string, unknown>)
    const lastSaved = () => saved()[saved().length - 1]

    it('saves the first board before it is shown', async () => {
      let land = () => {}
      vi.mocked(saveTaskProgress).mockImplementationOnce(
        () => new Promise<void>((resolve) => (land = resolve)),
      )
      mount([GAP], { persistKey: KEY })
      await settle()
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      expect(saved()[0]).toMatchObject({ won: 0, played: 0, errors: 0, board: GAP })
      expect(cells()).toHaveLength(0)
      expect(board().querySelector('img')).toBeNull()
      land()
      await settle()
      expect(cells()).toHaveLength(25)
    })

    it('saves a move before showing what it uncovered', async () => {
      mount([GAP], { persistKey: KEY })
      await settle()
      let land = () => {}
      vi.mocked(saveTaskProgress).mockImplementationOnce(
        () => new Promise<void>((resolve) => (land = resolve)),
      )
      tap(13)
      await settle()
      expect((lastSaved().play as MinesPlay).hits).toEqual([13])
      // Not on screen yet, and nothing else can be done meanwhile.
      expect(reads(13)).toBe('covered')
      tap(23)
      rightClick(3)
      expect(reads(23)).toBe('covered')
      expect(reads(3)).toBe('covered')
      land()
      await settle()
      expect(reads(13)).toBe('mine hit')
      expect(status()).toBe('Mine hit. Board lost')
    })

    it('shows a flag at once, and saves it', async () => {
      mount([GAP], { persistKey: KEY })
      await settle()
      vi.mocked(saveTaskProgress).mockImplementationOnce(() => new Promise<void>(() => undefined))
      rightClick(3)
      expect(reads(3)).toBe('flagged')
      await settle()
      expect((lastSaved().play as MinesPlay).flags).toEqual([3])
    })

    it('saves the next board before it is shown', async () => {
      mount([GAP, GAP2], { persistKey: KEY })
      await settle()
      tap(3)
      await settle()
      let land = () => {}
      vi.mocked(saveTaskProgress).mockImplementationOnce(
        () => new Promise<void>((resolve) => (land = resolve)),
      )
      fireEvent.click(screen.getByRole('button', { name: 'New board' }))
      await settle()
      expect(lastSaved()).toMatchObject({ won: 0, played: 1, errors: 1, board: GAP2 })
      // The lost board holds the table until the new one is on record.
      expect(status()).toBe('Mine hit. Board lost')
      land()
      await settle()
      expect(status()).toBe('Open every square that has no mine')
      expect(reads(9)).toBe('empty')
    })

    it('brings back the board as it stood before a reload', async () => {
      const play = toggleFlag(GAP, dig(GAP, firstPlay(GAP), 23), 8)
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 1, played: 4, errors: 6, board: GAP, play })
      mount([GAP2], { persistKey: KEY, boards: 3 })
      await settle()
      expect(loadTaskProgress).toHaveBeenCalledWith(KEY)
      expect(saveTaskProgress).not.toHaveBeenCalled()
      expect(reads(23)).toBe('1')
      expect(reads(8)).toBe('flagged')
      expect(reads(3)).toBe('covered')
      expect(screen.getByText('Boards 1 / 3')).toBeTruthy()
      expect(screen.getByText('3 mines left')).toBeTruthy()
      // The fifth board takes the fifth image, going round again.
      expect(board().querySelector('img')!.getAttribute('src')).toBe('/img/b')
    })

    it('brings back a lost board as lost, without counting it twice', async () => {
      const play = dig(GAP, firstPlay(GAP), 13)
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 0, played: 2, errors: 2, board: GAP, play })
      mount([GAP2], { persistKey: KEY })
      await settle()
      expect(status()).toBe('Mine hit. Board lost')
      fireEvent.click(screen.getByRole('button', { name: 'New board' }))
      await settle()
      expect(lastSaved()).toMatchObject({ won: 0, played: 3, errors: 3, board: GAP2 })
    })

    it('brings back the last board cleared, and times the task from its saved start', async () => {
      const onComplete = vi.fn()
      const play = REST.reduce((p, c) => dig(GAP, p, c), firstPlay(GAP))
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: 1,
        played: 3,
        errors: 4,
        board: GAP,
        play,
        wallStart: 1_000,
      })
      vi.spyOn(Date, 'now').mockReturnValue(61_000)
      mount([GAP2], { persistKey: KEY, onComplete })
      await settle()
      expect(status()).toBe('Board cleared!')
      expect(screen.getByText('Boards 2 / 2')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(4, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith(KEY)
    })

    it('saves when the task began, and keeps it through later saves', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5_000)
      mount([GAP], { persistKey: KEY })
      await settle()
      expect(saved()[0].wallStart).toBe(5_000)
      vi.mocked(Date.now).mockReturnValue(9_000)
      tap(23)
      await settle()
      expect(lastSaved().wallStart).toBe(5_000)
    })

    it('starts a new game when what was saved is not one', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 3, board: { cols: 5, rows: 5, mines: [5], start: 5 } })
      mount([GAP], { persistKey: KEY })
      await settle()
      expect(saved()[0]).toMatchObject({ won: 0, played: 0, errors: 0, board: GAP })
      expect(screen.getByText('Boards 0 / 2')).toBeTruthy()
      expect(cells()).toHaveLength(25)
    })

    it('puts a saved play right when it does not fit its board', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: -2,
        played: 'many',
        board: GAP,
        play: { open: [3, 0], flags: [0], hits: [4] },
      })
      mount([GAP], { persistKey: KEY })
      await settle()
      expect(screen.getByText('Boards 0 / 2')).toBeTruthy()
      expect(reads(0)).toBe('empty')
      expect(reads(3)).toBe('covered')
      expect(reads(4)).toBe('covered')
      expect(status()).toBe('Open every square that has no mine')
    })

    it('still plays when the saved game cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no database'))
      mount([GAP], { persistKey: KEY })
      await settle()
      expect(cells()).toHaveLength(25)
      vi.mocked(saveTaskProgress).mockRejectedValue(new Error('no database'))
      tap(23)
      await settle()
      expect(reads(23)).toBe('1')
    })
  })
})
