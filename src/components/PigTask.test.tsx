// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PIG_ROLL_MS, rollDie } from '../lib/pig'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'
import { PigTask } from './PigTask'

vi.mock('../lib/taskProgressStore', () => ({
  loadTaskProgress: vi.fn(async () => null),
  saveTaskProgress: vi.fn(async () => undefined),
  clearTaskProgress: vi.fn(async () => undefined),
}))

// The die is the only randomness in the task, so each test supplies its rolls.
vi.mock('../lib/pig', async (original) => ({
  ...(await original<typeof import('../lib/pig')>()),
  rollDie: vi.fn(),
}))

// The test image ids are not in the registry: give each a URL of its own.
vi.mock('../lib/puzzleImages', async (original) => ({
  ...(await original<typeof import('../lib/puzzleImages')>()),
  imageUrl: (id: string) => `/img/${id}`,
}))

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(loadTaskProgress).mockReset().mockResolvedValue(null)
  vi.mocked(saveTaskProgress).mockReset().mockResolvedValue(undefined)
  vi.mocked(clearTaskProgress).mockClear()
  vi.mocked(rollDie).mockReset()
  cleanup()
})

/** Mounts a task of two rounds of 20 points in 3 turns; the die gives `dice` in order. */
const mount = (dice: number[], props: Partial<Parameters<typeof PigTask>[0]> = {}) => {
  dice.forEach((d) => vi.mocked(rollDie).mockReturnValueOnce(d))
  return render(
    <PigTask
      imageIds={['a', 'b']}
      rounds={2}
      target={20}
      turns={3}
      hideTarget={false}
      nextLabel="Next"
      onComplete={() => undefined}
      {...props}
    />,
  )
}

/** Lets the saved game load, and a save land. */
const flush = () => act(async () => undefined)
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const press = (name: string) => fireEvent.click(button(name))
/** Rolls the die and waits for it to land. */
const roll = async () => {
  press('Roll')
  await flush()
  advance(PIG_ROLL_MS)
}
const rollAll = async (n: number) => {
  for (let i = 0; i < n; i++) await roll()
}
const status = () => screen.getByRole('status').textContent
const pot = () => document.querySelector('.pig-pot-value')!.textContent
const die = () => screen.getByRole('img').getAttribute('aria-label')
const table = () => document.querySelector('.pig-table')!
const turn = () => document.querySelector('.pig-turns span')!.textContent

describe('PigTask', () => {
  it('opens a round with nothing scored', () => {
    mount([])
    expect(status()).toBe('Reach 20 points in 3 turns')
    expect(screen.getByText('Rounds 0 / 2')).toBeTruthy()
    expect(turn()).toBe('Turn 1 of 3')
    expect(pot()).toBe('0')
    expect(die()).toBe('The die has not been rolled')
    expect(screen.getByText('Banked 0')).toBeTruthy()
    expect(screen.getByText('Target 20')).toBeTruthy()
    expect(button('Bank').disabled).toBe(true)
    expect(table().querySelector('img')!.getAttribute('src')).toBe('/img/a')
    expect(table().querySelectorAll('.pig-pips i')).toHaveLength(3)
  })

  it('hides how many rounds are needed when told to', () => {
    mount([], { hideTarget: true })
    expect(screen.getByText('Rounds 0')).toBeTruthy()
  })

  it('tumbles the die, then puts what it shows in the pot', async () => {
    mount([4])
    press('Roll')
    await flush()
    expect(status()).toBe('Rolling…')
    expect(die()).toBe('The die is rolling')
    expect(button('Roll').disabled).toBe(true)
    expect(pot()).toBe('0')
    advance(PIG_ROLL_MS - 1)
    expect(pot()).toBe('0')
    advance(1)
    expect(status()).toBe('Rolled a 4')
    expect(die()).toBe('The die shows 4')
    expect(pot()).toBe('4')
    expect(document.querySelectorAll('.pig-die-pip')).toHaveLength(4)
    expect(button('Bank 4').disabled).toBe(false)
    expect(turn()).toBe('Turn 1 of 3')
  })

  it('rolls once however often the button is pressed while the die is in the air', async () => {
    mount([4, 5])
    press('Roll')
    fireEvent.click(screen.getByText('Roll'))
    await flush()
    fireEvent.click(screen.getByText('Roll'))
    advance(PIG_ROLL_MS)
    expect(rollDie).toHaveBeenCalledTimes(1)
    expect(pot()).toBe('4')
  })

  it('empties the pot and ends the turn on a 1', async () => {
    mount([4, 6, 1])
    await rollAll(3)
    expect(status()).toBe('Rolled a 1. The pot is lost')
    expect(screen.getByRole('status').classList.contains('loss')).toBe(true)
    expect(pot()).toBe('0')
    expect(turn()).toBe('Turn 2 of 3')
    expect(screen.getByRole('img').classList.contains('bust')).toBe(true)
    expect(button('Bank').disabled).toBe(true)
  })

  it('banks the pot and ends the turn', async () => {
    mount([4, 5])
    await rollAll(2)
    press('Bank 9')
    expect(status()).toBe('Banked. 2 turns left')
    expect(screen.getByText('Banked 9')).toBeTruthy()
    expect(pot()).toBe('0')
    expect(turn()).toBe('Turn 2 of 3')
    expect(die()).toBe('The die has not been rolled')
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('9')
  })

  it('clears the image as the points come in', async () => {
    mount([5, 5])
    const veil = () => Number((table() as HTMLElement).style.getPropertyValue('--veil'))
    expect(veil()).toBe(1)
    await roll()
    expect(veil()).toBe(0.75)
    await roll()
    expect(veil()).toBe(0.5)
  })

  it('wins the round once the score and the pot together reach the target', async () => {
    mount([6, 6, 6, 6])
    await rollAll(3)
    press('Bank 18')
    expect(screen.getByText('Rounds 0 / 2')).toBeTruthy()
    // 18 banked and 6 in the pot is past 20: there is no need to bank it.
    await roll()
    expect(status()).toBe('Round won!')
    expect(screen.getByText('Rounds 1 / 2')).toBeTruthy()
  })

  it('shows a won round and offers the next', async () => {
    mount([6, 6, 6, 2])
    await rollAll(4)
    expect(status()).toBe('Round won!')
    expect(screen.getByRole('status').classList.contains('win')).toBe(true)
    expect(screen.getByText('Rounds 1 / 2')).toBeTruthy()
    expect(table().classList.contains('win')).toBe(true)
    expect((table() as HTMLElement).style.getPropertyValue('--veil')).toBe('0')
    expect(screen.queryByRole('button', { name: 'Roll' })).toBeNull()
    press('Next round')
    await flush()
    expect(status()).toBe('Reach 20 points in 3 turns')
    expect(screen.getByText('Rounds 1 / 2')).toBeTruthy()
    expect(screen.getByText('Banked 0')).toBeTruthy()
    // The next round has the next image.
    expect(table().querySelector('img')!.getAttribute('src')).toBe('/img/b')
  })

  it('loses the round when the turns run out, and deals a new one', async () => {
    mount([1, 1, 1])
    await rollAll(2)
    expect(status()).toBe('Rolled a 1. The pot is lost, and one turn is left')
    await roll()
    expect(status()).toBe('Rolled a 1. Round lost')
    expect(table().classList.contains('loss')).toBe(true)
    expect(screen.getByText('Rounds 0 / 2')).toBeTruthy()
    press('New round')
    await flush()
    expect(status()).toBe('Reach 20 points in 3 turns')
    expect(turn()).toBe('Turn 1 of 3')
    expect(table().querySelector('img')!.getAttribute('src')).toBe('/img/b')
  })

  it('does not let the pot be banked on the last turn, where it would lose the round', async () => {
    mount([5, 5, 5])
    await roll()
    press('Bank 5')
    await roll()
    press('Bank 5')
    expect(status()).toBe('Banked. Last turn')
    await roll()
    expect(pot()).toBe('5')
    expect(button('Bank').disabled).toBe(true)
    expect(button('Roll').disabled).toBe(false)
  })

  it('goes round the images again when there are more rounds than images', async () => {
    mount([1, 1, 1, 1], { imageIds: ['a'], turns: 1, rounds: 3 })
    await roll()
    press('New round')
    await flush()
    expect(table().querySelector('img')!.getAttribute('src')).toBe('/img/a')
  })

  it('reports the rounds played once enough are won', async () => {
    const onComplete = vi.fn()
    mount([1, 6, 6, 6, 6], { rounds: 1, turns: 1, onComplete })
    await roll()
    expect(status()).toBe('Rolled a 1. Round lost')
    press('New round')
    await flush()
    await rollAll(4)
    expect(status()).toBe('Round won!')
    expect(screen.getByText('Rounds 1 / 1')).toBeTruthy()
    press('Next')
    // Without a key to save under there is no saved start to measure from.
    expect(onComplete).toHaveBeenCalledWith(2, null)
  })

  describe('with a key to save under', () => {
    const KEY = '123:0'
    const saves = () => vi.mocked(saveTaskProgress).mock.calls.map((c) => c[1] as Record<string, unknown>)
    const lastSave = () => saves()[saves().length - 1]

    it('puts the first round on record before anything can be played', async () => {
      vi.spyOn(Date, 'now').mockReturnValue(5000)
      mount([4], { persistKey: KEY })
      expect(button('Roll').disabled).toBe(true)
      expect(table().querySelector('img')).toBeNull()
      await flush()
      expect(loadTaskProgress).toHaveBeenCalledWith(KEY)
      expect(saveTaskProgress).toHaveBeenCalledWith(KEY, {
        won: 0,
        played: 0,
        round: { score: 0, pot: 0, used: 0, last: 0 },
        wallStart: 5000,
      })
      expect(button('Roll').disabled).toBe(false)
      expect(table().querySelector('img')).not.toBeNull()
    })

    it('saves a roll before the die shows it', async () => {
      mount([4], { persistKey: KEY })
      await flush()
      // The save of the roll hangs until it is let go.
      let land: () => void = () => undefined
      vi.mocked(saveTaskProgress).mockImplementationOnce(
        () => new Promise<void>((resolve) => (land = resolve)),
      )
      press('Roll')
      await flush()
      expect(lastSave().round).toEqual({ score: 0, pot: 4, used: 0, last: 4 })
      advance(PIG_ROLL_MS * 3)
      expect(status()).toBe('Rolling…')
      expect(pot()).toBe('0')
      land()
      await flush()
      advance(PIG_ROLL_MS)
      expect(status()).toBe('Rolled a 4')
      expect(pot()).toBe('4')
    })

    it('shows the roll even when it could not be saved', async () => {
      mount([4], { persistKey: KEY })
      await flush()
      vi.mocked(saveTaskProgress).mockRejectedValueOnce(new Error('full'))
      await roll()
      expect(pot()).toBe('4')
    })

    it('saves a banked pot', async () => {
      mount([4], { persistKey: KEY })
      await flush()
      await roll()
      press('Bank 4')
      await flush()
      expect(lastSave().round).toEqual({ score: 4, pot: 0, used: 1, last: 0 })
    })

    it('counts a settled round when the next one is put on record', async () => {
      mount([6, 6, 6, 2], { persistKey: KEY })
      await flush()
      await rollAll(4)
      // The round on the table is still the won one: it is not counted yet.
      expect(lastSave()).toMatchObject({ won: 0, played: 0, round: { score: 0, pot: 20 } })
      press('Next round')
      await flush()
      expect(lastSave()).toMatchObject({
        won: 1,
        played: 1,
        round: { score: 0, pot: 0, used: 0, last: 0 },
      })
    })

    it('carries on with the game from before a reload', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: 1,
        played: 3,
        round: { score: 9, pot: 5, used: 1, last: 5 },
        wallStart: 1000,
      })
      mount([], { persistKey: KEY, rounds: 3 })
      await flush()
      expect(screen.getByText('Rounds 1 / 3')).toBeTruthy()
      expect(status()).toBe('Rolled a 5')
      expect(pot()).toBe('5')
      expect(screen.getByText('Banked 9')).toBeTruthy()
      expect(turn()).toBe('Turn 2 of 3')
      expect(die()).toBe('The die shows 5')
      // Three rounds are behind it: the fourth takes the second image.
      expect(table().querySelector('img')!.getAttribute('src')).toBe('/img/b')
      // Nothing was put on record in place of what was there.
      expect(saveTaskProgress).not.toHaveBeenCalled()
    })

    it('counts a round that was won before a reload once, not twice', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: 0,
        played: 0,
        round: { score: 12, pot: 8, used: 1, last: 2 },
        wallStart: 1000,
      })
      mount([], { persistKey: KEY })
      await flush()
      expect(status()).toBe('Round won!')
      expect(screen.getByText('Rounds 1 / 2')).toBeTruthy()
      press('Next round')
      await flush()
      expect(lastSave()).toMatchObject({ won: 1, played: 1 })
      expect(screen.getByText('Rounds 1 / 2')).toBeTruthy()
    })

    it('shows a round that ran out of turns before a reload as lost', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: 0,
        played: 0,
        round: { score: 12, pot: 0, used: 3, last: 0 },
        wallStart: 1000,
      })
      mount([], { persistKey: KEY })
      await flush()
      expect(status()).toBe('Out of turns. Round lost')
      expect(button('New round')).toBeTruthy()
    })

    it('starts afresh when what was stored is not a game', async () => {
      vi.mocked(loadTaskProgress).mockResolvedValue({ won: 4, round: 'gone' })
      mount([], { persistKey: KEY })
      await flush()
      expect(screen.getByText('Rounds 0 / 2')).toBeTruthy()
      expect(saves()).toHaveLength(1)
      expect(lastSave()).toMatchObject({ won: 0, played: 0 })
    })

    it('plays on when the store cannot be read', async () => {
      vi.mocked(loadTaskProgress).mockRejectedValue(new Error('blocked'))
      mount([4], { persistKey: KEY })
      await flush()
      await roll()
      expect(pot()).toBe('4')
    })

    it('reports the time since the saved start, and clears what it saved', async () => {
      const onComplete = vi.fn()
      vi.mocked(loadTaskProgress).mockResolvedValue({
        won: 1,
        played: 4,
        round: { score: 12, pot: 8, used: 1, last: 2 },
        wallStart: 1000,
      })
      vi.spyOn(Date, 'now').mockReturnValue(61_000)
      mount([], { persistKey: KEY, onComplete })
      await flush()
      press('Next')
      expect(onComplete).toHaveBeenCalledWith(5, 60_000)
      expect(clearTaskProgress).toHaveBeenCalledWith(KEY)
    })
  })
})
