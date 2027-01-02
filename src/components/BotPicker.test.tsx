// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BOTS, BOT_IDS } from '../lib/bots'
import { loadBotPrefs, openBotPrefs, type BotPrefs } from '../lib/botPrefs'
import type { SharedConfig } from '../lib/shareConfig'
import { UNIT_MS } from '../lib/time'
import { BotPicker } from './BotPicker'

beforeEach(() => {
  class MemoryStorage {
    private map = new Map<string, string>()
    getItem(k: string) {
      return this.map.has(k) ? this.map.get(k)! : null
    }
    setItem(k: string, v: string) {
      this.map.set(k, v)
    }
    removeItem(k: string) {
      this.map.delete(k)
    }
  }
  ;(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage()
})

afterEach(cleanup)

function open(over: Partial<BotPrefs> = {}, maxTimeOn = false) {
  const onPick = vi.fn<(config: SharedConfig) => void>()
  const onClose = vi.fn()
  const initial = { ...openBotPrefs(), ...over }
  render(
    <BotPicker
      initial={initial}
      maxTime={<span>max time controls</span>}
      maxTimeOn={maxTimeOn}
      onPick={onPick}
      onClose={onClose}
    />,
  )
  return { onPick, onClose, initial }
}

const card = (name: RegExp) => screen.getByRole('button', { name })

describe('BotPicker', () => {
  it('shows every bot, each with what it has to say', () => {
    const { initial } = open()
    expect(document.querySelectorAll('.bot-card')).toHaveLength(BOT_IDS.length)
    for (const name of ['Roxy', 'Greta', 'Ada', 'Vivienne', 'Clara', 'Ingrid', 'Poppy', 'Pixie', 'Raven', 'Trixie']) {
      expect(card(new RegExp(name))).toBeTruthy()
    }
    expect(card(/Roxy/).textContent).toContain('the Gambler')
    expect(card(/Roxy/).textContent).toContain(initial.moods.gambler!.line)
  })

  it('never names a mood', () => {
    open()
    const text = screen.getByRole('dialog').textContent!
    for (const bot of Object.values(BOTS)) for (const mood of bot.moods) expect(text).not.toContain(mood.id)
  })

  it('renames the bots when their gender is changed, and remembers the choice', () => {
    open()
    fireEvent.click(screen.getByRole('radio', { name: 'Men' }))
    for (const name of ['Ace', 'Bruno', 'Edgar', 'Dorian', 'Anselm', 'Viktor', 'Teddy', 'Gizmo', 'Magnus', 'Jasper']) {
      expect(card(new RegExp(name))).toBeTruthy()
    }
    expect(screen.queryByRole('button', { name: /Roxy/ })).toBeNull()
    expect(loadBotPrefs().gender).toBe('male')

    fireEvent.click(screen.getByRole('radio', { name: 'Neither' }))
    for (const name of ['Lucky', 'Sarge', 'Quill', 'Sable', 'Sage', 'Flint', 'Sunny', 'Glitch', 'Onyx', 'Jinx']) {
      expect(card(new RegExp(name))).toBeTruthy()
    }
  })

  it('hands over a sealed session from the bot that was picked', () => {
    const { onPick, initial } = open({ gender: 'male', amount: 2, unit: 'hours' })
    fireEvent.click(card(/Bruno/))
    expect(onPick).toHaveBeenCalledTimes(1)
    const config = onPick.mock.calls[0][0]
    expect(config.hideConfig).toBe(true)
    expect(config.name).toBe('Bruno the Drill Sergeant')
    expect(config.items.length).toBeGreaterThan(0)
    expect(config.bot).toEqual({
      id: 'sergeant',
      gender: 'male',
      mood: initial.moods.sergeant!.mood,
      line: initial.moods.sergeant!.line,
      suggestedMs: 2 * UNIT_MS.hours,
    })
  })

  it('keeps the time between the least and the most a bot can be asked for', () => {
    open({ amount: 30, unit: 'minutes' })
    fireEvent.change(screen.getByLabelText('Unit of time'), { target: { value: 'hours' } })
    // Half an hour is not a whole hour: it becomes the least there is.
    expect(loadBotPrefs()).toMatchObject({ amount: 1, unit: 'hours' })
    fireEvent.change(screen.getByLabelText('Unit of time'), { target: { value: 'minutes' } })
    expect(loadBotPrefs()).toMatchObject({ amount: 60, unit: 'minutes' })
  })

  it('warns while there is no max session time, and shows the controls for one', () => {
    open()
    expect(screen.getByText('max time controls')).toBeTruthy()
    expect(screen.getByText(/Without a max session time/)).toBeTruthy()
  })

  it('does not warn once a max session time is set', () => {
    open({}, true)
    expect(screen.queryByText(/Without a max session time/)).toBeNull()
  })

  it('closes on Escape and on its close button, without picking', () => {
    const { onPick, onClose } = open()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onPick).not.toHaveBeenCalled()
  })
})
