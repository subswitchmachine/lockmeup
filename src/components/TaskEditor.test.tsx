// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { newDraft, type TaskDraft } from '../lib/tasks'
import { TaskEditor } from './TaskEditor'

afterEach(cleanup)

const wheelDraft = (): Extract<TaskDraft, { kind: 'wheel' }> => {
  const draft = newDraft('wheel')
  if (draft.kind !== 'wheel') throw new Error('expected a wheel draft')
  return draft
}
const saveButton = () => screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement
/** The estimate line under the fields: its time, and what the time is made of. */
const estimateTime = () => document.querySelector('.modal-estimate-time')?.textContent ?? null
const estimateDetail = () => document.querySelector('.modal-estimate-detail')?.textContent ?? null

describe('TaskEditor', () => {
  it('renders the kind title and description by default', () => {
    render(
      <TaskEditor initial={newDraft('memory')} onSave={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(screen.getByRole('heading', { name: 'Memory' })).toBeTruthy()
    expect(screen.getByText(/Flip tiles two at a time/)).toBeTruthy()
  })

  it('lets the parent override the title (and hides the description)', () => {
    render(
      <TaskEditor
        initial={newDraft('memory')}
        title="Edit pool task"
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Edit pool task' })).toBeTruthy()
    expect(screen.queryByText(/Flip pairs of tiles/)).toBeNull()
  })

  it('calls onSave with the unchanged draft when Save is clicked without edits', () => {
    const onSave = vi.fn()
    const draft = newDraft('wait')
    render(<TaskEditor initial={draft} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0][0]).toEqual(draft)
  })

  it('calls onCancel when the Cancel button is clicked', () => {
    const onCancel = vi.fn()
    render(<TaskEditor initial={newDraft('wait')} onSave={vi.fn()} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })

  it('calls onCancel when the Escape key is pressed', () => {
    const onCancel = vi.fn()
    render(<TaskEditor initial={newDraft('wait')} onSave={vi.fn()} onCancel={onCancel} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onCancel).toHaveBeenCalled()
  })

  it('calls onCancel when the backdrop is clicked', () => {
    const onCancel = vi.fn()
    const { container } = render(
      <TaskEditor initial={newDraft('wait')} onSave={vi.fn()} onCancel={onCancel} />,
    )
    fireEvent.click(container.querySelector('.modal-backdrop')!)
    expect(onCancel).toHaveBeenCalled()
  })

  it('does NOT call onCancel when clicking inside the modal', () => {
    const onCancel = vi.fn()
    render(<TaskEditor initial={newDraft('wait')} onSave={vi.fn()} onCancel={onCancel} />)
    fireEvent.click(screen.getByRole('dialog'))
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('disables Save when a typing task has an empty line', () => {
    render(<TaskEditor initial={newDraft('typing')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    // Nothing to estimate until there is a line to type.
    expect(estimateTime()).toBeNull()
  })

  it('shows a time estimate in every task editor', () => {
    const kinds: TaskDraft['kind'][] = [
      'jigsaw', 'sliding', 'memory', 'wait', 'hold', 'focus', 'tap', 'sequence', 'steady', 'slots',
      'wheel', 'blackjack', 'scratch', 'mines', 'rotate', 'lights', 'pig', 'maze',
    ]
    for (const kind of kinds) {
      render(<TaskEditor initial={newDraft(kind)} onSave={vi.fn()} onCancel={vi.fn()} />)
      expect(screen.getByText('Estimated time'), kind).toBeTruthy()
      expect(estimateTime(), kind).toMatch(/\d (sec|min|h|days)$/)
      cleanup()
    }
  })

  it('words the estimate by how firm it is', () => {
    render(<TaskEditor initial={newDraft('wait')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(estimateTime()).toBe('5 min')
    cleanup()
    render(<TaskEditor initial={newDraft('hold')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(estimateTime()).toBe('at least 30 sec')
    // Only the tasks of chance say what their time is made of.
    expect(estimateDetail()).toBeNull()
    cleanup()
    render(
      <TaskEditor
        initial={{ ...newDraft('typing'), line: 'I will not open the box early.' } as TaskDraft}
        onSave={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    expect(estimateTime()).toBe('about 48 sec')
  })

  it('leaves the estimate out while a wheel cannot be saved', () => {
    const draft: TaskDraft = {
      ...wheelDraft(),
      segments: [{ ...wheelDraft().segments[0], spinAgain: true }],
    }
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(estimateTime()).toBeNull()
  })

  it('shows the odds and expected spins for a slot machine', () => {
    render(<TaskEditor initial={newDraft('slots')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Slot machine' })).toBeTruthy()
    expect(estimateTime()).toBe('about 6 min')
    expect(estimateDetail()).toBe('125 spins on average · jackpot 1 in 125 a spin')
  })

  it('updates the slot machine odds when the face count changes', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('slots')} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '10' } })
    expect(estimateTime()).toBe('about 50 min')
    expect(estimateDetail()).toBe('1,000 spins on average · jackpot 1 in 1,000 a spin')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ kind: 'slots', minFaces: 10, maxFaces: 10 })
  })

  it('offers a range of faces when the slot machine faces are random', () => {
    const draft: TaskDraft = { ...newDraft('slots'), facesRandom: true, minFaces: 5, maxFaces: 10 }
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getAllByRole('combobox')).toHaveLength(2)
    expect(estimateTime()).toBe('about 6–50 min')
    expect(estimateDetail()).toBe('125–1,000 spins on average · jackpot 1 in 125 to 1 in 1,000 a spin')
  })

  it('shows the win rate and the hands to expect for blackjack', () => {
    render(<TaskEditor initial={newDraft('blackjack')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Blackjack' })).toBeTruthy()
    expect(estimateTime()).toBe('about 2 min')
    expect(estimateDetail()).toBe('11 hands on average · sound play wins 43%')
  })

  it('expects many more hands of blackjack when a loss takes a win away', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('blackjack')} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByDisplayValue('Costs nothing'), { target: { value: 'lose-win' } })
    expect(estimateTime()).toBe('about 5 min')
    expect(estimateDetail()).toBe('30 hands on average · sound play wins 43%')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ kind: 'blackjack', onLoss: 'lose-win', minWins: 5 })
  })

  it('brings a blackjack target down to what a costly loss allows', () => {
    const onSave = vi.fn()
    const draft: TaskDraft = { ...newDraft('blackjack'), winsRandom: true, minWins: 40, maxWins: 300 }
    render(<TaskEditor initial={draft} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByDisplayValue('Costs nothing'), { target: { value: 'lose-win' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({ minWins: 40, maxWins: 50 })
  })

  it('shows the odds and the tickets to expect for a scratch card', () => {
    render(<TaskEditor initial={newDraft('scratch')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Scratch card' })).toBeTruthy()
    expect(estimateTime()).toBe('about 71 sec')
    expect(estimateDetail()).toBe('9 tickets on average · 1 in 3 wins')
  })

  it('saves a scratch card’s odds, marks, coin size and coin speed', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('scratch')} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByDisplayValue('1 time in 3'), { target: { value: '10' } })
    fireEvent.change(screen.getByDisplayValue('1'), { target: { value: '3' } })
    fireEvent.change(screen.getByDisplayValue('No limit'), { target: { value: 'slow' } })
    const before = estimateTime()
    fireEvent.change(screen.getByDisplayValue('Large'), { target: { value: 'small' } })
    // A smaller coin has further to travel: the estimate moves with it.
    expect(estimateTime()).not.toBe(before)
    expect(estimateDetail()).toBe('30 tickets on average · 1 in 10 wins')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'scratch',
      oneIn: 10,
      marks: 3,
      speed: 'slow',
      coin: 'small',
    })
  })

  it('offers odds a share code brought in, though the list does not have them', () => {
    const draft = { ...newDraft('scratch'), oneIn: 7 } as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('1 time in 7')).toBeTruthy()
  })

  it('shows the odds and the boards to expect for minesweeper', () => {
    render(<TaskEditor initial={newDraft('mines')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Minesweeper' })).toBeTruthy()
    expect(estimateTime()).toMatch(/^about \d+ min$/)
    expect(estimateDetail()).toMatch(/^\d+ boards? on average · careful play clears \d+%$/)
  })

  it('saves a minesweeper board’s size, mines and the hits it survives', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('mines')} onSave={onSave} onCancel={vi.fn()} />)
    const before = estimateDetail()
    fireEvent.change(screen.getByDisplayValue('Medium (10 × 14)'), { target: { value: 'small' } })
    // The mine counts on offer follow the board's size.
    fireEvent.change(screen.getByDisplayValue('Normal (14)'), { target: { value: 'many' } })
    expect(screen.getByDisplayValue('Many (18)')).toBeTruthy()
    fireEvent.change(screen.getByDisplayValue('0'), { target: { value: '2' } })
    expect(estimateDetail()).not.toBe(before)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'mines',
      size: 'small',
      density: 'many',
      lives: 2,
    })
  })

  it('reads minesweeper values a share code brought in as ones it offers', () => {
    const draft = { ...newDraft('mines'), size: 'vast', density: 'none', lives: 9 } as unknown as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('Medium (10 × 14)')).toBeTruthy()
    expect(screen.getByDisplayValue('Normal (22)')).toBeTruthy()
    expect(screen.getByDisplayValue('3')).toBeTruthy()
  })

  it('saves the tiles and the assist of a rotate puzzle', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('rotate')} onSave={onSave} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Rotate the tiles' })).toBeTruthy()
    expect(estimateTime()).toBe('about 48 sec')
    fireEvent.change(screen.getByDisplayValue('4'), { target: { value: '7' } })
    expect(estimateTime()).toBe('about 2 min')
    fireEvent.click(screen.getByLabelText('Mark the top of hard-to-read tiles'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'rotate',
      minSize: 7,
      maxSize: 7,
      assist: false,
    })
  })

  it('shows a rotate size a share code brought in as one it offers', () => {
    const draft = { ...newDraft('rotate'), minSize: 40, maxSize: 40 } as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('12')).toBeTruthy()
  })

  it('saves the tiles and the presses of a lights out puzzle', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('lights')} onSave={onSave} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Lights out' })).toBeTruthy()
    const before = estimateTime()
    fireEvent.change(screen.getByDisplayValue('4'), { target: { value: '5' } })
    fireEvent.change(screen.getByDisplayValue('6'), { target: { value: '9' } })
    // More presses to undo: the estimate moves with them.
    expect(estimateTime()).not.toBe(before)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'lights',
      minSize: 5,
      maxSize: 5,
      minPresses: 9,
      maxPresses: 9,
    })
  })

  it('shows lights out values a share code brought in as ones it offers', () => {
    const draft = { ...newDraft('lights'), minSize: 40, maxSize: 40, minPresses: 900, maxPresses: 900 } as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('8')).toBeTruthy()
    expect(screen.getByDisplayValue('48')).toBeTruthy()
  })

  it('shows what a round of pig asks for and the rounds to expect', () => {
    render(<TaskEditor initial={newDraft('pig')} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Pig' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Normal (53 points)' })).toBeTruthy()
    expect(screen.getByRole('option', { name: 'Brutal (82 points)' })).toBeTruthy()
    expect(estimateTime()).toBe('about 2 min')
    expect(estimateDetail()).toBe('2 rounds on average · the best play wins 50%')
  })

  it('saves the rounds, the turns and the difficulty of a game of pig', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('pig')} onSave={onSave} onCancel={vi.fn()} />)
    fireEvent.change(screen.getByDisplayValue('5'), { target: { value: '8' } })
    // The points on offer follow the turns.
    fireEvent.change(screen.getByDisplayValue('Normal (79 points)'), { target: { value: 'hard' } })
    expect(screen.getByDisplayValue('Hard (95 points)')).toBeTruthy()
    expect(estimateDetail()).toMatch(/^3 rounds on average · the best play wins 3\d%$/)
    fireEvent.click(screen.getByText('random'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'pig',
      roundsRandom: true,
      turns: 8,
      difficulty: 'hard',
    })
  })

  it('reads pig values a share code brought in as ones it offers', () => {
    const draft = { ...newDraft('pig'), turns: 400, difficulty: 'impossible' } as unknown as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('10')).toBeTruthy()
    expect(screen.getByDisplayValue('Normal (96 points)')).toBeTruthy()
  })

  it('saves the size, the keys and the fog of a maze', () => {
    const onSave = vi.fn()
    render(<TaskEditor initial={newDraft('maze')} onSave={onSave} onCancel={vi.fn()} />)
    expect(screen.getByRole('heading', { name: 'Fog maze' })).toBeTruthy()
    const before = estimateTime()
    fireEvent.change(screen.getByDisplayValue('8'), { target: { value: '12' } })
    // A bigger maze takes longer to walk.
    expect(estimateTime()).not.toBe(before)
    fireEvent.change(screen.getByDisplayValue('0'), { target: { value: '3' } })
    fireEvent.click(screen.getByLabelText('Hide again what is out of sight'))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(onSave.mock.calls[0][0]).toMatchObject({
      kind: 'maze',
      minSize: 12,
      maxSize: 12,
      minKeys: 3,
      maxKeys: 3,
      forget: true,
    })
  })

  it('shows maze values a share code brought in as ones it offers', () => {
    const draft = { ...newDraft('maze'), minSize: 400, maxSize: 400, minKeys: 60, maxKeys: 60 } as TaskDraft
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByDisplayValue('16')).toBeTruthy()
    expect(screen.getByDisplayValue('5')).toBeTruthy()
  })

  it('shows a wheel with a preview, a row per kind of wedge and what to expect', () => {
    const { container } = render(
      <TaskEditor initial={newDraft('wheel')} onSave={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(screen.getByRole('heading', { name: 'Wheel of fortune' })).toBeTruthy()
    expect(container.querySelectorAll('.wheel-row')).toHaveLength(6)
    expect(container.querySelectorAll('.wheel-editor-preview .wheel-wedge')).toHaveLength(8)
    expect(screen.getByText('8 of 24 wedges')).toBeTruthy()
    expect(estimateTime()).toMatch(/^about \d+ min$/)
    expect(estimateDetail()).toMatch(/^3\.\d spins on average · 1 run in 20 reaches \d+ min$/)
  })

  it('offers no multiplier of zero', () => {
    render(<TaskEditor initial={newDraft('wheel')} onSave={vi.fn()} onCancel={vi.fn()} />)
    const [first] = screen.getAllByLabelText('Multiplier') as HTMLSelectElement[]
    const values = Array.from(first.options).map((o) => o.value)
    expect(values).toEqual(['1', '0.5', '1.5', '2', '3'])
  })

  it('replaces the wedges with a preset', () => {
    const onSave = vi.fn()
    const { container } = render(
      <TaskEditor initial={newDraft('wheel')} onSave={onSave} onCancel={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cruel' }))
    expect(screen.getByText('10 of 24 wedges')).toBeTruthy()
    expect(container.querySelectorAll('.wheel-editor-preview .wheel-wedge')).toHaveLength(10)
    fireEvent.click(saveButton())
    const saved = onSave.mock.calls[0][0]
    expect(saved.kind).toBe('wheel')
    expect(saved.segments.some((s: { multiplier: number }) => s.multiplier === 3)).toBe(true)
  })

  it('adds, edits and removes wedges', () => {
    const onSave = vi.fn()
    const { container } = render(
      <TaskEditor initial={newDraft('wheel')} onSave={onSave} onCancel={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: '+ Add wedge' }))
    expect(container.querySelectorAll('.wheel-row')).toHaveLength(7)
    expect(screen.getByText('9 of 24 wedges')).toBeTruthy()

    const multipliers = screen.getAllByLabelText('Multiplier')
    fireEvent.change(multipliers[6], { target: { value: '0.5' } })
    const signs = screen.getAllByLabelText('Add or take off time')
    fireEvent.change(signs[6], { target: { value: 'subtract' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove wedge' })[0])
    expect(container.querySelectorAll('.wheel-row')).toHaveLength(6)

    fireEvent.click(saveButton())
    const { segments } = onSave.mock.calls[0][0]
    expect(segments).toHaveLength(6)
    expect(segments[5]).toMatchObject({ amount: 5, subtract: true, multiplier: 0.5, copies: 1 })
  })

  it('will not save a wheel on which every wedge spins again', () => {
    const draft: TaskDraft = {
      ...wheelDraft(),
      segments: [{ ...wheelDraft().segments[0], spinAgain: true }],
    }
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByText(/At least one wedge must not grant another spin/)).toBeTruthy()
    expect(saveButton().disabled).toBe(true)
  })

  it('will not save a wheel of one wedge, and stops adding at the limit', () => {
    const one: TaskDraft = {
      ...wheelDraft(),
      segments: [{ ...wheelDraft().segments[0], copies: 1 }],
    }
    const { unmount } = render(<TaskEditor initial={one} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(screen.getByText(/A wheel needs at least 2 wedges/)).toBeTruthy()
    expect(saveButton().disabled).toBe(true)
    unmount()

    const full: TaskDraft = {
      ...wheelDraft(),
      segments: [{ ...wheelDraft().segments[0], copies: 24 }],
    }
    render(<TaskEditor initial={full} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect(
      (screen.getByRole('button', { name: '+ Add wedge' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(saveButton().disabled).toBe(false)
  })

  it('hides the mystery toggles on a blind wheel, and shows every wedge as "?"', () => {
    const { container } = render(
      <TaskEditor initial={newDraft('wheel')} onSave={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(screen.getAllByLabelText('mystery')).toHaveLength(6)
    fireEvent.click(screen.getByLabelText('Hide every wedge until it is landed on'))
    expect(screen.queryAllByLabelText('mystery')).toHaveLength(0)
    const labels = Array.from(container.querySelectorAll('.wheel-editor-preview text'))
    expect(labels.every((t) => t.textContent === '?')).toBe(true)
  })

  it('sets a cap on the wait and reflects it in what to expect', () => {
    const onSave = vi.fn()
    const draft: TaskDraft = { ...wheelDraft(), minSpins: 20, maxSpins: 20 }
    render(<TaskEditor initial={draft} onSave={onSave} onCancel={vi.fn()} />)
    // Twenty spins of this wheel run far past two hours, so the cap is the wait.
    expect(estimateTime()).not.toBe('about 2 h')
    fireEvent.click(screen.getByLabelText('Cap the wait'))
    expect(estimateTime()).toBe('about 2 h')
    fireEvent.click(saveButton())
    expect(onSave.mock.calls[0][0].cap).toEqual({ enabled: true, amount: 2, unit: 'hours' })
  })

  it('enables Save once the typing line is non-blank', () => {
    const draft: TaskDraft = { ...newDraft('typing'), line: 'hello' }
    render(<TaskEditor initial={draft} onSave={vi.fn()} onCancel={vi.fn()} />)
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
