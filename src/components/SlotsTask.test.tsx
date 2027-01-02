// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANTICIPATION_MS,
  CELEBRATE_MS,
  SHOWCASE_MS,
  SLOT_SYMBOLS,
  WHEEL_STOP_MS,
  presetRules,
  slotRules,
  type SlotSymbol,
} from '../lib/slots'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { SlotsTask } from './SlotsTask'

// Pictures by id, so the tests can tell one from another.
vi.mock('../lib/puzzleImages', () => ({ imageUrl: (id: string) => `img/${id}.jpg` }))

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockClear()
  vi.mocked(clearTaskProgress).mockClear()
  cleanup()
})

const SPIN_MS = WHEEL_STOP_MS[2]
const IMAGES = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
const fair = presetRules('fair', true)

const mount = (props: Partial<Parameters<typeof SlotsTask>[0]> = {}) =>
  render(
    <SlotsTask
      imageIds={IMAGES}
      goal={500}
      rules={fair}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )

const face = (symbol: SlotSymbol, rules = fair) => rules.reel.indexOf(symbol)
// A turning wheel draws its face with Math.random: this is the draw that lands on a symbol.
const draw = (symbol: SlotSymbol, rules = fair) => (face(symbol, rules) + 0.5) / rules.reel.length
/** Makes the next spin stop on these symbols, one for each wheel that turns. */
const rig = (...symbols: SlotSymbol[]) => {
  const spy = vi.spyOn(Math, 'random')
  for (const s of symbols) spy.mockReturnValueOnce(draw(s))
}

// A spin is put on record before a wheel moves, so a press needs the save to land.
const pressSpin = () => act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Spin' })))
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const settleLoad = () => act(async () => undefined)
const spinTo = async (...symbols: SlotSymbol[]) => {
  rig(...symbols)
  await pressSpin()
}
const status = () => screen.getByRole('status').textContent

describe('SlotsTask', () => {
  it('renders three wheels, the score, the multiplier and a spin button', () => {
    const { container } = mount()
    expect(container.querySelectorAll('.slots-wheel')).toHaveLength(3)
    expect(screen.getByText('Points 0 / 500')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Spin' })).toBeTruthy()
    expect(screen.getByLabelText('The next win pays times 1')).toBeTruthy()
    expect(status()).toBe('Line up the symbols')
  })

  it('puts a symbol on every face, and one picture on every face of a symbol', () => {
    const { container } = mount()
    const cells = [...container.querySelectorAll<HTMLElement>('.slots-cell')]
    // Sixteen faces and three repeated cells on each of three wheels.
    expect(cells).toHaveLength(3 * (fair.reel.length + 3))
    for (const symbol of SLOT_SYMBOLS) {
      const of = cells.filter((c) => c.dataset.symbol === symbol)
      expect(of.length).toBeGreaterThan(0)
      const pictures = new Set(of.map((c) => c.querySelector('img')?.getAttribute('src')))
      expect(pictures.size).toBe(1)
      expect(of.every((c) => c.querySelector('.slots-badge'))).toBe(true)
    }
    const all = new Set(cells.map((c) => c.querySelector('img')?.getAttribute('src')))
    expect(all.size).toBe(SLOT_SYMBOLS.length)
  })

  it('keeps faces of one symbol apart on every wheel', () => {
    const { container } = mount()
    for (const strip of container.querySelectorAll('.slots-strip')) {
      const symbols = [...strip.querySelectorAll<HTMLElement>('.slots-cell')].map((c) => c.dataset.symbol)
      symbols.slice(1).forEach((s, i) => expect(s).not.toBe(symbols[i]))
    }
  })

  it('shows the symbol alone when there are no pictures', () => {
    const { container } = mount({ imageIds: [] })
    expect(container.querySelector('.slots-cell img')).toBeNull()
    expect(container.querySelectorAll('.slots-cell.bare .slots-badge').length).toBeGreaterThan(0)
  })

  it('hides how many points are needed when asked to', () => {
    const { container } = mount({ hideTarget: true })
    expect(screen.getByText('Points 0')).toBeTruthy()
    expect(screen.queryByText(/\/ 500/)).toBeNull()
    // No bar either: how full it is would give the goal away.
    expect(container.querySelector('.slots-meter')).toBeNull()
  })

  describe('the points a spin won', () => {
    const gain = (container: HTMLElement) => container.querySelector('.slots-machine .slots-gain')

    it('are shown large over the machine once the wheels have stopped', async () => {
      const { container } = mount()
      expect(gain(container)).toBeNull()
      await spinTo('bell', 'bell', 'star')
      // Still turning: nothing of the result is shown yet.
      expect(gain(container)).toBeNull()
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(gain(container)?.textContent).toBe('+2')
      expect(gain(container)?.classList.contains('win')).toBe(true)
    })

    it('count the multiplier in', async () => {
      const { container } = mount()
      await spinTo('bell', 'bell', 'star')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      await spinTo('star', 'star', 'cherry')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(status()).toBe('Two stars: 4 ×2 = +8')
      expect(gain(container)?.textContent).toBe('+8')
    })

    it('are shown as a loss when skulls take points', async () => {
      const { container } = mount()
      await spinTo('seven', 'seven', 'cherry')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      await spinTo('skull', 'cherry', 'bell')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(gain(container)?.textContent).toBe('−10')
      expect(gain(container)?.classList.contains('loss')).toBe(true)
    })

    it('are left out when a spin changes nothing', async () => {
      const { container } = mount()
      await spinTo('cherry', 'bell', 'star')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(status()).toBe('No win')
      expect(gain(container)).toBeNull()
      // A skull with nothing to take.
      await spinTo('skull', 'bell', 'star')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(gain(container)).toBeNull()
    })

    it('go when the next spin starts', async () => {
      const { container } = mount()
      await spinTo('bell', 'bell', 'star')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(gain(container)).toBeTruthy()
      await spinTo('cherry', 'bell', 'star')
      expect(gain(container)).toBeNull()
    })

    it('close the caption of a picture shown large, set apart from the words', async () => {
      const { container } = mount()
      await spinTo('star', 'star', 'star')
      advance(SPIN_MS + ANTICIPATION_MS)
      const caption = container.querySelector('.slots-showcase-caption')
      expect(caption?.textContent).toBe('Three stars: +40')
      expect(caption?.querySelector('strong')?.textContent).toBe('+40')
    })
  })

  describe('the score bar', () => {
    const fill = (container: HTMLElement) =>
      (container.querySelector('.slots-meter-fill') as HTMLElement).style.height
    const line = (...symbols: SlotSymbol[]) => symbols.map((s) => face(s))

    it('stands beside the wheels, empty at the start', () => {
      const { container } = mount()
      const meter = container.querySelector('.slots-row > .slots-meter')
      expect(meter).toBeTruthy()
      expect(container.querySelector('.slots-row > .slots-machine')).toBeTruthy()
      expect(fill(container)).toBe('0%')
    })

    it('fills as the score nears the goal, once the wheels have stopped', async () => {
      const { container } = mount({ goal: 100 })
      await spinTo('diamond', 'diamond', 'diamond')
      // Still turning: nothing of the result is shown yet.
      expect(fill(container)).toBe('0%')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(screen.getByText('Points 80 / 100')).toBeTruthy()
      expect(fill(container)).toBe('80%')
    })

    it('sinks when skulls take points', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        score: 120,
        spins: 3,
        streak: 0,
        faces: line('cherry', 'bell', 'star'),
        held: [false, false, false],
        wallStart: 1000,
      })
      const { container } = mount({ persistKey: 'k', goal: 200 })
      await settleLoad()
      expect(fill(container)).toBe('60%')
      await spinTo('skull', 'skull', 'cherry')
      advance(WHEEL_STOP_MS[2] + ANTICIPATION_MS)
      expect(screen.getByText('Points 70 / 200')).toBeTruthy()
      expect(fill(container)).toBe('35%')
    })

    it('is full, and no more, when the score passes the goal', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        score: 120,
        spins: 14,
        streak: 1,
        faces: line('key', 'bell', 'star'),
        held: [true, false, false],
        wallStart: 1000,
      })
      const { container } = mount({ persistKey: 'k' })
      await settleLoad()
      expect(fill(container)).toBe('24%')
      await spinTo('seven', 'seven')
      advance(WHEEL_STOP_MS[1] + ANTICIPATION_MS)
      expect(screen.getByText('Points 520 / 500')).toBeTruthy()
      expect(fill(container)).toBe('100%')
    })
  })

  it('scores nothing on a miss', async () => {
    mount()
    await spinTo('cherry', 'bell', 'star')
    expect(status()).toBe('Spinning…')
    advance(SPIN_MS)
    expect(status()).toBe('No win')
    expect(screen.getByText('Points 0 / 500')).toBeTruthy()
    expect(screen.getByText('1 spin')).toBeTruthy()
  })

  it('does not show a result before the last wheel stops', async () => {
    mount()
    await spinTo('cherry', 'cherry', 'star')
    advance(SPIN_MS - 1)
    expect(status()).toBe('Spinning…')
    expect(screen.getByText('Points 0 / 500')).toBeTruthy()
    advance(1)
    expect(status()).toBe('Two cherries: +1')
    expect(screen.getByText('Points 1 / 500')).toBeTruthy()
  })

  it('pays more for wins in a row, and starts again after a miss', async () => {
    mount()
    await spinTo('bell', 'bell', 'star')
    advance(SPIN_MS)
    expect(screen.getByLabelText('The next win pays times 2')).toBeTruthy()
    await spinTo('bell', 'bell', 'star')
    advance(SPIN_MS)
    expect(status()).toBe('Two bells: 2 ×2 = +4')
    expect(screen.getByText('Points 6 / 500')).toBeTruthy()
    expect(screen.getByLabelText('The next win pays times 3')).toBeTruthy()
    await spinTo('cherry', 'bell', 'star')
    advance(SPIN_MS)
    expect(screen.getByLabelText('The next win pays times 1')).toBeTruthy()
  })

  it('takes points for a skull', async () => {
    const { container } = mount()
    await spinTo('seven', 'seven', 'cherry')
    // Two sevens promise a good line, so the last wheel runs on.
    advance(SPIN_MS + ANTICIPATION_MS)
    expect(screen.getByText('Points 25 / 500')).toBeTruthy()
    await spinTo('skull', 'seven', 'seven')
    advance(SPIN_MS)
    expect(status()).toBe('A skull: −10')
    expect(screen.getByText('Points 15 / 500')).toBeTruthy()
    expect(container.querySelector('.slots-machine.loss')).toBeTruthy()
  })

  it('shows the picture of three of a kind large, after the last wheel has run on', async () => {
    const { container } = mount()
    await spinTo('star', 'star', 'star')
    advance(SPIN_MS)
    // Two stars promise a good line: the last wheel is still turning.
    expect(status()).toBe('Spinning…')
    expect(container.querySelector('.slots-wheel.tease')).toBeTruthy()
    advance(ANTICIPATION_MS)
    const showcase = container.querySelector('.slots-showcase')
    expect(showcase?.textContent).toBe('Three stars: +40')
    // The star is the third symbol, so it shows the third picture.
    expect(showcase?.querySelector('img')?.getAttribute('src')).toBe('img/c.jpg')
    expect(screen.getByText('Points 40 / 500')).toBeTruthy()
  })

  it('stops the last wheel on time when the others promise little', async () => {
    const { container } = mount()
    await spinTo('cherry', 'cherry', 'cherry')
    advance(SPIN_MS)
    expect(container.querySelector('.slots-showcase')?.textContent).toBe('Three cherries: +10')
  })

  it('holds the large picture for its full time: no click, press or key skips it', async () => {
    const { container } = mount()
    await spinTo('cherry', 'cherry', 'cherry')
    advance(SPIN_MS)
    const random = vi.spyOn(Math, 'random')
    random.mockClear()
    await pressSpin()
    fireEvent.click(container.querySelector('.slots-showcase')!)
    fireEvent.keyDown(window, { code: 'Space' })
    advance(SHOWCASE_MS - 1)
    expect(container.querySelector('.slots-showcase')).toBeTruthy()
    expect(random).not.toHaveBeenCalled()
    expect(screen.getByText('1 spin')).toBeTruthy()
    advance(1)
    expect(container.querySelector('.slots-showcase')).toBeNull()
    await spinTo('cherry', 'bell', 'star')
    advance(SPIN_MS)
    expect(screen.getByText('2 spins')).toBeTruthy()
  })

  it('ignores presses while the wheels are turning', async () => {
    mount()
    await spinTo('cherry', 'bell', 'star')
    advance(500)
    await pressSpin()
    advance(SPIN_MS)
    expect(screen.getByText('1 spin')).toBeTruthy()
  })

  it('spins on Space, but not while the key is held down', async () => {
    mount()
    rig('cherry', 'bell', 'star')
    await act(async () => void fireEvent.keyDown(window, { code: 'Space', repeat: true }))
    expect(status()).toBe('Line up the symbols')
    await act(async () => void fireEvent.keyDown(window, { code: 'Space' }))
    expect(status()).toBe('Spinning…')
    advance(SPIN_MS)
    expect(screen.getByText('1 spin')).toBeTruthy()
  })

  describe('sticky keys', () => {
    it('holds a key that lands, and turns only the other wheels on the next spin', async () => {
      const { container } = mount()
      await spinTo('key', 'bell', 'star')
      advance(SPIN_MS)
      // The key pairs with the better of the two.
      expect(status()).toBe('Two stars: +4')
      expect(screen.getByText('Held')).toBeTruthy()
      expect(container.querySelectorAll('.slots-wheel.held')).toHaveLength(1)

      // Two draws, for the two wheels that turn; they stop sooner with one fewer to wait for.
      await spinTo('bell', 'bell')
      expect(container.querySelectorAll('.slots-wheel.turning')).toHaveLength(2)
      advance(WHEEL_STOP_MS[1])
      expect(container.querySelector('.slots-showcase')?.textContent).toBe('Three bells: 20 ×2 = +40')
      expect(screen.queryByText('Held')).toBeNull()
    })

    it('makes the last wheel run on from the start when two keys are held', async () => {
      const { container } = mount()
      await spinTo('key', 'key', 'cherry')
      advance(SPIN_MS + ANTICIPATION_MS)
      advance(SHOWCASE_MS)
      expect(screen.getAllByText('Held')).toHaveLength(2)
      await spinTo('key')
      expect(container.querySelector('.slots-wheel.tease')).toBeTruthy()
      advance(WHEEL_STOP_MS[0] + ANTICIPATION_MS)
      expect(container.querySelector('.slots-showcase')?.textContent).toBe('Jackpot! 500 ×2 = +1,000')
      expect(screen.queryByText('Held')).toBeNull()
    })

    it('holds nothing on a machine whose keys do not stick', async () => {
      const loose = presetRules('fair', false)
      mount({ rules: loose })
      const spy = vi.spyOn(Math, 'random')
      for (const s of ['key', 'bell', 'star'] as const) spy.mockReturnValueOnce(draw(s, loose))
      await pressSpin()
      advance(SPIN_MS)
      expect(status()).toBe('Two stars: +4')
      expect(screen.queryByText('Held')).toBeNull()
    })
  })

  describe('the pay table', () => {
    it('lists what every symbol pays on this machine', () => {
      mount()
      fireEvent.click(screen.getByRole('button', { name: 'Pays' }))
      const table = screen.getByRole('dialog', { name: 'What the machine pays' })
      const row = (name: string) =>
        [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent?.includes(name))?.textContent
      expect(row('cherry')).toContain('4110')
      expect(row('seven')).toContain('125200')
      expect(row('key')).toContain('1wild500')
      expect(row('skull')).toContain('2−50lose half')
      expect(table.textContent).toContain('A key that lands stays put for the next spin.')
    })

    it('says so when three skulls take everything, and when keys do not stick', () => {
      mount({ rules: presetRules('cruel', false) })
      fireEvent.click(screen.getByRole('button', { name: 'Pays' }))
      const table = screen.getByRole('dialog', { name: 'What the machine pays' })
      expect(table.textContent).toContain('lose all')
      expect(table.textContent).not.toContain('stays put')
    })

    it('leaves out what a wheel of the user\'s own does not have', () => {
      const faces = { cherry: 5, bell: 0, star: 0, diamond: 0, seven: 2, key: 0, skull: 0 }
      const { container } = mount({ rules: slotRules(faces, true, false) })
      // Seven faces and three repeated cells on each wheel, of two symbols only.
      expect(container.querySelectorAll('.slots-cell')).toHaveLength(3 * (7 + 3))
      expect(container.querySelector('[data-symbol="bell"]')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Pays' }))
      const table = screen.getByRole('dialog', { name: 'What the machine pays' })
      const names = [...table.querySelectorAll('tbody th')].map((th) => th.textContent?.trim())
      expect(names).toEqual(['🍒 cherry', '7 seven'])
      expect(table.textContent).toContain('A wheel has 7 faces.')
      expect(table.textContent).not.toContain('key')
      expect(table.textContent).not.toContain('skull')
    })

    describe('at a glance beside the machine', () => {
      const side = () => screen.getByRole('complementary', { name: 'Pays at a glance' })
      // A line as it reads: how many of the symbol, then what it is worth.
      const lines = () =>
        [...side().querySelectorAll('.slots-combo')].map((combo) => {
          const badges = combo.querySelectorAll('.slots-badge')
          return `${badges[0].textContent}×${badges.length} ${combo.querySelector('.slots-combo-worth')?.textContent}`
        })

      it('gives each line as its symbols and what it is worth, and nothing else', () => {
        mount()
        expect(lines()).toEqual([
          '🍒×2 1',
          '🍒×3 10',
          '🔔×2 2',
          '🔔×3 20',
          '⭐×2 4',
          '⭐×3 40',
          '💎×2 8',
          '💎×3 80',
          '7×2 25',
          '7×3 200',
          '🔑×1 wild',
          '🔑×3 500',
          '💀×1 −10',
          '💀×2 −50',
          '💀×3 lose half',
        ])
        expect(side().querySelector('table')).toBeNull()
        expect(side().textContent).not.toContain('A wheel has')
        // It is there without the Pays button being pressed, and is no dialog.
        expect(screen.queryByRole('dialog')).toBeNull()
      })

      it('says each line in words for a screen reader', () => {
        mount()
        const labels = [...side().querySelectorAll('li')].map((li) => li.getAttribute('aria-label'))
        expect(labels).toContain('Two cherries: 1. Three cherries: 10.')
        expect(labels).toContain('A key is wild. Three keys: 500.')
        expect(labels).toContain('One skull: lose 10. Two skulls: lose 50.')
        expect(labels).toContain('Three skulls: lose half.')
      })

      it('says when three skulls take everything', () => {
        mount({ rules: presetRules('cruel', true) })
        expect(lines()).toContain('💀×3 lose all')
      })

      it('leaves out what the wheel does not have', () => {
        const faces = { cherry: 5, bell: 0, star: 0, diamond: 0, seven: 2, key: 0, skull: 0 }
        mount({ rules: slotRules(faces, true, false) })
        expect(lines()).toEqual(['🍒×2 1', '🍒×3 10', '7×2 25', '7×3 200'])
      })
    })

    it('stops the machine while it is open', async () => {
      mount()
      fireEvent.click(screen.getByRole('button', { name: 'Pays' }))
      const random = vi.spyOn(Math, 'random')
      await act(async () => void fireEvent.keyDown(window, { code: 'Space' }))
      expect(random).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Back to the machine' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      await spinTo('cherry', 'bell', 'star')
      advance(SPIN_MS)
      expect(screen.getByText('1 spin')).toBeTruthy()
    })
  })

  describe('reaching the goal', () => {
    it('finishes after a pause and reports the spins taken', async () => {
      const onComplete = vi.fn()
      mount({ goal: 5, onComplete })
      await spinTo('cherry', 'bell', 'star')
      advance(SPIN_MS)
      await spinTo('diamond', 'diamond', 'cherry')
      advance(SPIN_MS + ANTICIPATION_MS)
      expect(status()).toBe('Two diamonds: +8')
      // The result stays up for a moment, and nothing more can be spun.
      await pressSpin()
      expect(screen.getByText('2 spins')).toBeTruthy()
      advance(CELEBRATE_MS)
      expect(screen.getByRole('heading', { name: 'Goal reached' })).toBeTruthy()
      expect(screen.getByText('It took 2 spins.')).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(onComplete).toHaveBeenCalledWith(2, null)
    })

    it('shows a three of a kind for its full time first', async () => {
      const { container } = mount({ goal: 10 })
      await spinTo('cherry', 'cherry', 'cherry')
      advance(SPIN_MS)
      expect(container.querySelector('.slots-showcase')).toBeTruthy()
      advance(SHOWCASE_MS - 1)
      expect(screen.queryByRole('heading', { name: 'Goal reached' })).toBeNull()
      advance(1)
      expect(screen.getByRole('heading', { name: 'Goal reached' })).toBeTruthy()
    })

    it('does not finish while the score is short of the goal', async () => {
      mount({ goal: 9 })
      await spinTo('diamond', 'diamond', 'cherry')
      advance(SPIN_MS + ANTICIPATION_MS + CELEBRATE_MS)
      expect(screen.queryByRole('heading', { name: 'Goal reached' })).toBeNull()
      expect(screen.getByText('Points 8 / 9')).toBeTruthy()
    })
  })

  describe('saved progress', () => {
    const line = (...symbols: SlotSymbol[]) => symbols.map((s) => face(s))

    it('waits for the saved game before it can be spun', async () => {
      let resolve: (v: unknown) => void = () => undefined
      vi.mocked(loadTaskProgress).mockReturnValue(new Promise((r) => (resolve = r)))
      mount({ persistKey: 'k' })
      const random = vi.spyOn(Math, 'random')
      await pressSpin()
      expect(random).not.toHaveBeenCalled()
      await act(async () => resolve(null))
      await spinTo('cherry', 'bell', 'star')
      advance(SPIN_MS)
      expect(screen.getByText('1 spin')).toBeTruthy()
    })

    it('puts the opening game on record, with when the task began', async () => {
      vi.setSystemTime(5000)
      mount({ persistKey: 'k' })
      await settleLoad()
      expect(saveTaskProgress).toHaveBeenCalledWith(
        'k',
        expect.objectContaining({ score: 0, spins: 0, streak: 0, wallStart: 5000 }),
      )
    })

    it('puts a spin on record before a wheel stops', async () => {
      mount({ persistKey: 'k' })
      await settleLoad()
      vi.mocked(saveTaskProgress).mockClear()
      await spinTo('key', 'seven', 'cherry')
      // Nothing is shown yet, and the whole result is already saved.
      expect(status()).toBe('Spinning…')
      expect(screen.getByText('Points 0 / 500')).toBeTruthy()
      expect(saveTaskProgress).toHaveBeenCalledTimes(1)
      expect(saveTaskProgress).toHaveBeenCalledWith(
        'k',
        expect.objectContaining({
          score: 25,
          spins: 1,
          streak: 1,
          faces: line('key', 'seven', 'cherry'),
          held: [true, false, false],
        }),
      )
    })

    it('does not move a wheel until the spin is on record', async () => {
      mount({ persistKey: 'k' })
      await settleLoad()
      let saved: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockReturnValueOnce(new Promise<void>((r) => (saved = r)))
      await spinTo('cherry', 'cherry', 'star')
      advance(SPIN_MS * 2)
      expect(status()).toBe('Spinning…')
      await act(async () => saved())
      advance(SPIN_MS)
      expect(status()).toBe('Two cherries: +1')
    })

    it('carries on from a saved game, held key and run of wins included', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        score: 120,
        spins: 14,
        streak: 1,
        faces: line('key', 'bell', 'star'),
        held: [true, false, false],
        wallStart: 1000,
      })
      mount({ persistKey: 'k' })
      await settleLoad()
      expect(screen.getByText('Points 120 / 500')).toBeTruthy()
      expect(screen.getByText('14 spins')).toBeTruthy()
      expect(screen.getByText('Held')).toBeTruthy()
      expect(screen.getByLabelText('The next win pays times 2')).toBeTruthy()
      // The opening game is not written over the saved one.
      expect(saveTaskProgress).not.toHaveBeenCalled()
      await spinTo('seven', 'seven')
      advance(WHEEL_STOP_MS[1] + ANTICIPATION_MS)
      expect(screen.getByText('Points 520 / 500')).toBeTruthy()
    })

    it('starts clean from the first machine\'s saved progress', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 1, spins: 40 })
      mount({ persistKey: 'k' })
      await settleLoad()
      expect(screen.getByText('Points 0 / 500')).toBeTruthy()
      expect(screen.getByText('0 spins')).toBeTruthy()
    })

    it('is finished at once when the saved score has reached the goal', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        score: 510,
        spins: 90,
        streak: 0,
        faces: line('cherry', 'bell', 'star'),
        held: [false, false, false],
        wallStart: 1000,
      })
      vi.setSystemTime(61_000)
      const onComplete = vi.fn()
      mount({ persistKey: 'k', onComplete })
      await settleLoad()
      expect(screen.getByRole('heading', { name: 'Goal reached' })).toBeTruthy()
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      // The time since the task began, before the reload included.
      expect(onComplete).toHaveBeenCalledWith(90, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith('k')
    })

    it('still spins when the progress store cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('no store'))
      mount({ persistKey: 'k' })
      await settleLoad()
      await spinTo('cherry', 'bell', 'star')
      advance(SPIN_MS)
      expect(screen.getByText('1 spin')).toBeTruthy()
    })
  })
})
