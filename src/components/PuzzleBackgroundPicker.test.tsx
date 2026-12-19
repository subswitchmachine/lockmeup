// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PUZZLE_COLORS, PUZZLE_PATTERNS, type PuzzleBackground } from '../lib/puzzleBackground'
import { PuzzleBackgroundPicker } from './PuzzleBackgroundPicker'

afterEach(cleanup)

const value: PuzzleBackground = { color: 'white', pattern: 'none' }
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Background' }))

describe('PuzzleBackgroundPicker', () => {
  it('shows only the button until opened, then every colour and pattern', () => {
    render(<PuzzleBackgroundPicker value={value} onChange={() => undefined} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    open()
    expect(screen.getByRole('dialog')).toBeTruthy()
    for (const c of PUZZLE_COLORS) expect(screen.getByRole('button', { name: c.label })).toBeTruthy()
    for (const p of PUZZLE_PATTERNS) expect(screen.getByRole('button', { name: p.label })).toBeTruthy()
  })

  it('marks the current colour and pattern as pressed', () => {
    render(<PuzzleBackgroundPicker value={{ color: 'navy', pattern: 'grid' }} onChange={() => undefined} />)
    open()
    const pressed = screen
      .getAllByRole('button')
      .filter((b) => b.getAttribute('aria-pressed') === 'true')
      .map((b) => b.getAttribute('aria-label'))
    expect(pressed).toEqual(['Navy', 'Grid'])
  })

  it('changes one of colour and pattern at a time and stays open', () => {
    const onChange = vi.fn()
    render(<PuzzleBackgroundPicker value={value} onChange={onChange} />)
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Felt green' }))
    fireEvent.click(screen.getByRole('button', { name: 'Dots' }))
    expect(onChange.mock.calls).toEqual([
      [{ color: 'felt', pattern: 'none' }],
      [{ color: 'white', pattern: 'dots' }],
    ])
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('closes on Escape, on the button, and on a press outside', () => {
    render(<PuzzleBackgroundPicker value={value} onChange={() => undefined} />)
    open()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()

    open()
    open()
    expect(screen.queryByRole('dialog')).toBeNull()

    open()
    fireEvent.pointerDown(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
