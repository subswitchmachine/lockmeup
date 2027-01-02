// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LockMeta } from '../hooks/useLockbox'
import { MAZE_DIRS, beside, buildMaze, canGo } from '../lib/maze'
import { dig, firstPlay, type MinesBoard } from '../lib/mines'
import { newGrid, packGrid, stamp } from '../lib/scratch'
import { presetRules } from '../lib/slots'
import { loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import type { TaskSpec } from '../lib/tasks'
import { TaskRunner } from './TaskRunner'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

afterEach(() => {
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockClear()
  cleanup()
})

// Lets a task's saved progress load, and its first save land.
const settle = () => act(async () => undefined)

const baseOptions: LockMeta['options'] = {
  hideMode: 'show',
  stepCountRandom: false,
  maxTotalMs: null,
  maxTotalRandom: false,
  pools: [],
}

const lock = (tasks: TaskSpec[], completedCount = 0): LockMeta => ({
  tasks,
  completedCount,
  lockedAt: 0,
  options: baseOptions,
})

describe('TaskRunner', () => {
  it('renders the "Releasing…" panel when every task is complete', () => {
    const meta = lock([{ kind: 'wait', durationMs: 1000, random: false, slideMs: null }], 1)
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Releasing…')).toBeTruthy()
    expect(screen.getByText(/your combination is being revealed/i)).toBeTruthy()
  })

  it('renders the wait countdown for a wait task', () => {
    const meta = lock([{ kind: 'wait', durationMs: 90_000, random: false, slideMs: null }])
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Wait')).toBeTruthy()
    expect(screen.getByText('1m 30s')).toBeTruthy()
  })

  it('renders the typing task with its line', () => {
    const meta = lock([
      {
        kind: 'typing',
        line: 'hello world',
        reps: 1,
        random: false,
        minPenaltyReps: 0,
        maxPenaltyReps: 0,
        slideMs: null,
      },
    ])
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Write the line')).toBeTruthy()
    expect(screen.getByRole('textbox')).toBeTruthy()
  })

  it('hides the timer when hideMode is hide-random and the task is random', () => {
    const meta: LockMeta = {
      tasks: [{ kind: 'wait', durationMs: 60_000, random: true, slideMs: null }],
      completedCount: 0,
      lockedAt: 0,
      options: { ...baseOptions, hideMode: 'hide-random' },
    }
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    // The hidden-countdown placeholder ⏳ appears via aria-label.
    expect(screen.getByLabelText('Time remaining is hidden')).toBeTruthy()
  })

  it('still shows the timer for a fixed task when hideMode is hide-random', () => {
    const meta: LockMeta = {
      tasks: [{ kind: 'wait', durationMs: 60_000, random: false, slideMs: null }],
      completedCount: 0,
      lockedAt: 0,
      options: { ...baseOptions, hideMode: 'hide-random' },
    }
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('1m 0s')).toBeTruthy()
  })

  it('hides the timer for every task when hideMode is hide-all', () => {
    const meta: LockMeta = {
      tasks: [{ kind: 'wait', durationMs: 60_000, random: false, slideMs: null }],
      completedCount: 0,
      lockedAt: 0,
      options: { ...baseOptions, hideMode: 'hide-all' },
    }
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByLabelText('Time remaining is hidden')).toBeTruthy()
  })

  it('shows the proceed panel with "Unlock" for the last task once its wait is over', async () => {
    // The wait takes its start from `now` once any saved start has loaded, so
    // mount with `now < unlockAt` and then rerender past the deadline.
    const meta = lock([{ kind: 'wait', durationMs: 1000, random: false, slideMs: null }])
    const { rerender } = render(
      <TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />,
    )
    await settle()
    rerender(<TaskRunner meta={meta} now={5000} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText("Time's up")).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unlock' })).toBeTruthy()
  })

  it('shows "Next task" on intermediate tasks', async () => {
    const meta = lock([
      { kind: 'wait', durationMs: 1000, random: false, slideMs: null },
      { kind: 'wait', durationMs: 1000, random: false, slideMs: null },
    ])
    const { rerender } = render(
      <TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />,
    )
    await settle()
    rerender(<TaskRunner meta={meta} now={5000} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Next task' })).toBeTruthy()
  })

  it('saves the start of a wait under the lock and step it belongs to', async () => {
    const meta: LockMeta = {
      ...lock([
        { kind: 'wait', durationMs: 1000, random: false, slideMs: null },
        { kind: 'wait', durationMs: 60_000, random: false, slideMs: null },
      ]),
      lockedAt: 777,
      completedCount: 1,
    }
    render(<TaskRunner meta={meta} now={5000} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(loadTaskProgress).toHaveBeenCalledWith('777:1')
    expect(saveTaskProgress).toHaveBeenCalledWith(
      '777:1',
      expect.objectContaining({ waitStart: 5000 }),
    )
  })

  it('carries on with a wait that was running before a reload', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: 0, wallStart: 0 })
    const meta = lock([{ kind: 'wait', durationMs: 90_000, random: false, slideMs: null }])
    render(<TaskRunner meta={meta} now={60_000} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(screen.getByText('0m 30s')).toBeTruthy()
  })

  it('holds a wait that has run out until the time is verified', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: 0, wallStart: 0 })
    const meta = lock([{ kind: 'wait', durationMs: 1000, random: false, slideMs: null }])
    const { rerender } = render(
      <TaskRunner meta={meta} now={5000} timeVerified={false} onTaskComplete={vi.fn()} />,
    )
    await settle()
    expect(screen.queryByText("Time's up")).toBeNull()
    expect(screen.getByText(/Couldn't verify the time online/)).toBeTruthy()
    rerender(<TaskRunner meta={meta} now={5000} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText("Time's up")).toBeTruthy()
  })

  it('logs a wait by the time it took across reloads, not since this page loaded', async () => {
    vi.mocked(loadTaskProgress).mockResolvedValue({ waitStart: 0, wallStart: 1000 })
    vi.spyOn(Date, 'now').mockReturnValue(3_601_000)
    const onTaskComplete = vi.fn()
    const meta = lock([{ kind: 'wait', durationMs: 1000, random: false, slideMs: null }])
    render(<TaskRunner meta={meta} now={5000} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({ kind: 'wait', durationMs: 3_600_000, errors: 0 })
  })

  const points: TaskSpec = {
    kind: 'slots',
    imageIds: ['a', 'b'],
    goal: 300,
    rules: presetRules('fair', true),
    random: true,
  }

  it('renders the slot machine with its point goal', () => {
    render(<TaskRunner meta={lock([points])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
    expect(screen.getByText('Points 0 / 300')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Pays' })).toBeTruthy()
  })

  it('hides a random point goal when hideMode is hide-random', () => {
    const meta: LockMeta = {
      ...lock([points]),
      options: { ...baseOptions, hideMode: 'hide-random' },
    }
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Points 0')).toBeTruthy()
  })

  // A lock made before the point goal: it has to stay playable as it was.
  const slots: TaskSpec = { kind: 'slots', imageIds: ['a', 'b'], faces: 3, jackpots: 4, random: true }

  it('renders the first slot machine for a lock made with it', () => {
    render(<TaskRunner meta={lock([slots])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
    expect(screen.getByText('Jackpots 0 / 4')).toBeTruthy()
  })

  it('hides a random jackpot target when hideMode is hide-random', () => {
    const meta: LockMeta = {
      ...lock([slots]),
      options: { ...baseOptions, hideMode: 'hide-random' },
    }
    render(<TaskRunner meta={meta} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Jackpots 0')).toBeTruthy()
  })

  it('shows a fixed jackpot target under hide-random, and hides it under hide-all', () => {
    const fixed: TaskSpec = { ...slots, random: false }
    const meta = (hideMode: LockMeta['options']['hideMode']): LockMeta => ({
      ...lock([fixed]),
      options: { ...baseOptions, hideMode },
    })
    render(<TaskRunner meta={meta('hide-random')} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Jackpots 0 / 4')).toBeTruthy()
    cleanup()
    render(<TaskRunner meta={meta('hide-all')} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Jackpots 0')).toBeTruthy()
  })

  const blackjack: TaskSpec = {
    kind: 'blackjack',
    imageIds: ['a', 'b'],
    wins: 4,
    random: true,
    decks: 1,
    onLoss: 'none',
  }

  it('renders blackjack with its win target', () => {
    render(<TaskRunner meta={lock([blackjack])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Deal' })).toBeTruthy()
    expect(screen.getByText('Wins 0 / 4')).toBeTruthy()
  })

  it('hides a random win target under hide-random, and a fixed one only under hide-all', () => {
    const meta = (spec: TaskSpec, hideMode: LockMeta['options']['hideMode']): LockMeta => ({
      ...lock([spec]),
      options: { ...baseOptions, hideMode },
    })
    const fixed: TaskSpec = { ...blackjack, random: false }
    render(<TaskRunner meta={meta(blackjack, 'hide-random')} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Wins 0')).toBeTruthy()
    cleanup()
    render(<TaskRunner meta={meta(fixed, 'hide-random')} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Wins 0 / 4')).toBeTruthy()
    cleanup()
    render(<TaskRunner meta={meta(fixed, 'hide-all')} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Wins 0')).toBeTruthy()
  })

  it('logs the hands a game of blackjack took', async () => {
    const onTaskComplete = vi.fn()
    // A saved game with the last win already banked.
    vi.mocked(loadTaskProgress).mockResolvedValue({
      won: 4,
      hands: 9,
      shoe: Array.from({ length: 52 }, (_, i) => i),
      pos: 0,
      actions: null,
    })
    render(<TaskRunner meta={lock([blackjack])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(loadTaskProgress).toHaveBeenCalledWith('0:0')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'blackjack',
      durationMs: expect.any(Number),
      errors: 0,
      hands: 9,
    })
  })

  const scratch: TaskSpec = {
    kind: 'scratch',
    imageIds: ['a', 'b'],
    wins: 4,
    random: true,
    oneIn: 3,
    marks: 2,
    speed: 'none',
    coin: 'large',
  }

  it('renders a scratch card with its win target, hidden when it was random', () => {
    render(<TaskRunner meta={lock([scratch])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Next ticket' })).toBeTruthy()
    expect(screen.getByText('Wins 0 / 4')).toBeTruthy()
    cleanup()
    const hidden: LockMeta = { ...lock([scratch]), options: { ...baseOptions, hideMode: 'hide-random' } }
    render(<TaskRunner meta={hidden} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(screen.getByText('Wins 0')).toBeTruthy()
  })

  it('gives a scratch card the coin size it was locked with', () => {
    const coinWidth = () =>
      document.querySelector<HTMLElement>('.scratch-ticket')!.style.getPropertyValue('--scratch-coin')
    render(<TaskRunner meta={lock([scratch])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    expect(coinWidth()).toBe('14%')
    cleanup()
    render(
      <TaskRunner meta={lock([{ ...scratch, coin: 'small' }])} now={0} timeVerified onTaskComplete={vi.fn()} />,
    )
    expect(coinWidth()).toBe('5%')
  })

  it('logs the tickets a scratch card took', async () => {
    const onTaskComplete = vi.fn()
    // A saved game with the last winning ticket already scratched.
    const grid = newGrid()
    stamp(grid, 0.5, 0.7)
    vi.mocked(loadTaskProgress).mockResolvedValue({
      won: 3,
      tickets: 11,
      ticket: { marks: [{ x: 0.5, y: 0.7 }], bad: -1 },
      grid: packGrid(grid),
    })
    render(<TaskRunner meta={lock([scratch])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(loadTaskProgress).toHaveBeenCalledWith('0:0')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'scratch',
      durationMs: expect.any(Number),
      errors: 0,
      tickets: 12,
    })
  })

  const mines: TaskSpec = {
    kind: 'mines',
    imageIds: ['a', 'b'],
    boards: 3,
    random: true,
    cols: 8,
    rows: 11,
    mines: 14,
    lives: 1,
  }

  it('renders minesweeper with its board and target, hidden when it was random', async () => {
    render(<TaskRunner meta={lock([mines])} now={0} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(document.querySelectorAll('.mines-cell')).toHaveLength(88)
    expect(screen.getByText('Boards 0 / 3')).toBeTruthy()
    expect(screen.getByText('14 mines left')).toBeTruthy()
    expect(screen.getByText(/This board survives 1 mine/)).toBeTruthy()
    cleanup()
    const hidden: LockMeta = { ...lock([mines]), options: { ...baseOptions, hideMode: 'hide-random' } }
    render(<TaskRunner meta={hidden} now={0} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(screen.getByText('Boards 0')).toBeTruthy()
  })

  it('logs the mines a game of minesweeper hit', async () => {
    const onTaskComplete = vi.fn()
    // A saved game with the last board already cleared, after one mine on it.
    const board: MinesBoard = { cols: 5, rows: 5, mines: [3, 8, 13, 18], start: 5 }
    const play = [3, 23, 4, 9, 14, 19, 24].reduce((p, c) => dig(board, p, c), firstPlay(board))
    vi.mocked(loadTaskProgress).mockResolvedValue({ won: 2, played: 5, errors: 4, board, play })
    render(<TaskRunner meta={lock([mines])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(loadTaskProgress).toHaveBeenCalledWith('0:0')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'mines',
      durationMs: expect.any(Number),
      errors: 5,
    })
  })

  it('renders rotate the tiles, and logs it when it is solved', async () => {
    const onTaskComplete = vi.fn()
    // An image that loads as soon as it is given a source.
    class LoadedImage {
      onload: (() => void) | null = null
      naturalWidth = 100
      naturalHeight = 100
      set src(_url: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', LoadedImage)
    vi.mocked(loadTaskProgress).mockResolvedValue({ cols: 2, rows: 2, turns: [0, 0, 3, 0], wallStart: 0 })
    const rotate: TaskSpec = { kind: 'rotate', imageId: 'a', size: 2, assist: true }
    render(<TaskRunner meta={lock([rotate])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    const tiles = document.querySelectorAll<HTMLButtonElement>('.rotate-tile')
    expect(tiles).toHaveLength(4)
    fireEvent.click(tiles[2])
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    vi.unstubAllGlobals()
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'rotate',
      durationMs: expect.any(Number),
      errors: 0,
    })
  })

  it('renders lights out, hides its presses when they were random, and logs it when solved', async () => {
    const onTaskComplete = vi.fn()
    // An image that loads as soon as it is given a source.
    class LoadedImage {
      onload: (() => void) | null = null
      naturalWidth = 100
      naturalHeight = 100
      set src(_url: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', LoadedImage)
    // One press of the top left corner away from solved.
    const saved = { cols: 3, rows: 3, lit: [1, 1, 0, 1, 0, 0, 0, 0, 0], goal: 4, taken: 2, wallStart: 0 }
    vi.mocked(loadTaskProgress).mockResolvedValue(saved)
    const lights: TaskSpec = { kind: 'lights', imageId: 'a', size: 3, presses: 4, random: true }
    const hidden: LockMeta = { ...lock([lights]), options: { ...baseOptions, hideMode: 'hide-random' } }
    render(<TaskRunner meta={hidden} now={0} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(screen.getByText('2 presses')).toBeTruthy()
    expect(screen.queryByText(/can be done in/)).toBeNull()
    cleanup()
    render(<TaskRunner meta={lock([lights])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(screen.getByText('can be done in 4')).toBeTruthy()
    const tiles = document.querySelectorAll<HTMLButtonElement>('.lights-tile')
    expect(tiles).toHaveLength(9)
    fireEvent.click(tiles[0])
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    vi.unstubAllGlobals()
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'lights',
      durationMs: expect.any(Number),
      errors: 0,
    })
  })

  it('renders pig, hides its rounds when they were random, and logs the rounds played', async () => {
    const onTaskComplete = vi.fn()
    // Two rounds behind it, one of them won, and the round on the table just won too.
    const saved = { won: 1, played: 2, round: { score: 40, pot: 14, used: 2, last: 6 }, wallStart: 0 }
    vi.mocked(loadTaskProgress).mockResolvedValue(saved)
    const pig: TaskSpec = { kind: 'pig', imageIds: ['a'], rounds: 2, random: true, target: 53, turns: 5 }
    const hidden: LockMeta = { ...lock([pig]), options: { ...baseOptions, hideMode: 'hide-random' } }
    render(<TaskRunner meta={hidden} now={0} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(screen.getByText('Rounds 2')).toBeTruthy()
    cleanup()
    render(<TaskRunner meta={lock([pig])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(screen.getByText('Rounds 2 / 2')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Round won!')
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'pig',
      durationMs: expect.any(Number),
      errors: 0,
      rounds: 3,
    })
  })

  it('renders a fog maze, hides its keys when they were random, and logs it when solved', async () => {
    const onTaskComplete = vi.fn()
    // An image that loads as soon as it is given a source.
    class LoadedImage {
      onload: (() => void) | null = null
      naturalWidth = 100
      naturalHeight = 100
      set src(_url: string) {
        queueMicrotask(() => this.onload?.())
      }
    }
    vi.stubGlobal('Image', LoadedImage)
    // The maze the task will build, to find the step before its way out.
    const built = buildMaze(4, 4, 99, 1)
    // The way out is a dead end, so one side of it is open.
    const side = MAZE_DIRS.find((d) => canGo(built, built.exit, d))!
    const before = beside(built.cols, built.rows, built.exit, side)!
    const saved = {
      cols: 4,
      rows: 4,
      at: before,
      seen: new Array(16).fill(1),
      found: built.keys,
      moves: 20,
      wallStart: 0,
    }
    vi.mocked(loadTaskProgress).mockResolvedValue(saved)
    const maze: TaskSpec = {
      kind: 'maze',
      imageId: 'a',
      size: 4,
      seed: 99,
      keys: 1,
      random: true,
      forget: false,
    }
    const hidden: LockMeta = { ...lock([maze]), options: { ...baseOptions, hideMode: 'hide-random' } }
    render(<TaskRunner meta={hidden} now={0} timeVerified onTaskComplete={vi.fn()} />)
    await settle()
    expect(screen.getByText('Keys 1')).toBeTruthy()
    cleanup()
    render(<TaskRunner meta={lock([maze])} now={0} timeVerified onTaskComplete={onTaskComplete} />)
    await settle()
    expect(screen.getByText('Keys 1 / 1')).toBeTruthy()
    expect(document.querySelectorAll('.maze-cell')).toHaveLength(16)
    // The step back in is the other way.
    const label = { up: 'Down', right: 'Left', down: 'Up', left: 'Right' }[side]
    fireEvent.click(screen.getByRole('button', { name: label }))
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    vi.unstubAllGlobals()
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'maze',
      durationMs: expect.any(Number),
      errors: 0,
    })
  })

  const wheel: TaskSpec = {
    kind: 'wheel',
    segments: [
      { addMs: 600_000, multiplier: 1, spinAgain: false, mystery: false },
      { addMs: 0, multiplier: 2, spinAgain: false, mystery: false },
    ],
    landed: [0, 1],
    spins: 2,
    random: true,
    capMs: null,
    slideMs: null,
  }
  const wheelMeta = (spec: TaskSpec, hideMode: LockMeta['options']['hideMode']): LockMeta => ({
    ...lock([spec]),
    options: { ...baseOptions, hideMode },
  })

  it('renders the wheel of fortune with its spins left and its tally', () => {
    const { container } = render(
      <TaskRunner meta={lock([wheel])} now={0} timeVerified onTaskComplete={vi.fn()} />,
    )
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
    expect(screen.getByText('2 spins left')).toBeTruthy()
    expect(container.querySelector('.wheel-tally')).toBeTruthy()
  })

  it('hides a random spin count under hide-random, but keeps the tally', () => {
    const { container } = render(
      <TaskRunner meta={wheelMeta(wheel, 'hide-random')} now={0} timeVerified onTaskComplete={vi.fn()} />,
    )
    expect(screen.queryByText(/spins left/)).toBeNull()
    expect(container.querySelector('.wheel-tally')).toBeTruthy()
  })

  it('shows a fixed spin count under hide-random', () => {
    render(
      <TaskRunner
        meta={wheelMeta({ ...wheel, random: false }, 'hide-random')}
        now={0}
        timeVerified
        onTaskComplete={vi.fn()}
      />,
    )
    expect(screen.getByText('2 spins left')).toBeTruthy()
  })

  it('hides the spin count and the tally of a wheel under hide-all', () => {
    const { container } = render(
      <TaskRunner
        meta={wheelMeta({ ...wheel, random: false }, 'hide-all')}
        now={0}
        timeVerified
        onTaskComplete={vi.fn()}
      />,
    )
    expect(screen.queryByText(/spins left/)).toBeNull()
    expect(container.querySelector('.wheel-tally')).toBeNull()
  })

  it('logs a finished wheel with its spins', async () => {
    vi.mocked(loadTaskProgress).mockImplementation(async (key) =>
      key === '0:0' ? { spun: 2, wallStart: 1000 } : { waitStart: 0, wallStart: 1000 },
    )
    vi.spyOn(Date, 'now').mockReturnValue(1_201_000)
    const onTaskComplete = vi.fn()
    render(
      <TaskRunner meta={lock([wheel])} now={1_200_000} timeVerified onTaskComplete={onTaskComplete} />,
    )
    await settle()
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }))
    expect(onTaskComplete).toHaveBeenCalledWith({
      kind: 'wheel',
      durationMs: 1_200_000,
      errors: 0,
      spins: 2,
    })
  })
})
