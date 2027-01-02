// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddMenu } from './AddMenu'
import { KIND_LABEL } from './flowModel'

afterEach(cleanup)

const open = () => fireEvent.click(screen.getByRole('button', { name: '+ Add' }))
/** A tile is named by its task alone: the icon is left out of the name. */
const tile = (name: string) => screen.getByRole('button', { name })

describe('AddMenu', () => {
  it('starts closed and opens a dialog on the trigger click', () => {
    render(<AddMenu onAdd={() => undefined} />)
    expect(screen.queryByRole('dialog')).toBeNull()
    open()
    expect(screen.getByRole('dialog', { name: 'Add a task' })).toBeTruthy()
  })

  it('shows every task kind as a tile', () => {
    render(<AddMenu onAdd={() => undefined} />)
    open()
    for (const label of Object.values(KIND_LABEL)) {
      // "🧘 Hold still" → "Hold still". Names are matched whole, since several
      // are part of another (Hold / Hold still).
      expect(tile(label.slice(label.indexOf(' ') + 1))).toBeTruthy()
    }
    // Every tile, and the button that closes the dialog.
    expect(screen.getByRole('dialog').querySelectorAll('button')).toHaveLength(
      Object.keys(KIND_LABEL).length + 1,
    )
  })

  it('shows the icon apart from the name', () => {
    render(<AddMenu onAdd={() => undefined} />)
    open()
    expect(tile('Memory').textContent).toBe('🃏Memory')
  })

  it('hides the Groups section when neither pool nor loop is allowed', () => {
    render(<AddMenu onAdd={() => undefined} />)
    open()
    expect(screen.queryByText('Groups')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Pool' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Loop' })).toBeNull()
  })

  it('shows Pool when allowPool is set', () => {
    render(<AddMenu onAdd={() => undefined} allowPool />)
    open()
    expect(screen.getByRole('dialog', { name: 'Add a task or a group' })).toBeTruthy()
    expect(screen.getByText('Groups')).toBeTruthy()
    expect(tile('Pool')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Loop' })).toBeNull()
  })

  it('shows Loop when allowLoop is set', () => {
    render(<AddMenu onAdd={() => undefined} allowLoop />)
    open()
    expect(tile('Loop')).toBeTruthy()
  })

  it('emits the selected task kind and closes', () => {
    const onAdd = vi.fn()
    render(<AddMenu onAdd={onAdd} allowPool allowLoop />)
    open()
    fireEvent.click(tile('Memory'))
    expect(onAdd).toHaveBeenCalledWith('memory')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('emits "pool" / "loop" sentinels for the group tiles', () => {
    const onAdd = vi.fn()
    render(<AddMenu onAdd={onAdd} allowPool allowLoop />)
    open()
    fireEvent.click(tile('Pool'))
    expect(onAdd).toHaveBeenLastCalledWith('pool')

    open()
    fireEvent.click(tile('Loop'))
    expect(onAdd).toHaveBeenLastCalledWith('loop')
  })

  it('closes without adding on a click outside the dialog', () => {
    const onAdd = vi.fn()
    render(<AddMenu onAdd={onAdd} />)
    open()
    fireEvent.click(screen.getByRole('dialog').parentElement!)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('stays open on a click inside the dialog that picks nothing', () => {
    render(<AddMenu onAdd={() => undefined} />)
    open()
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('closes on Cancel and on Escape, and gives the focus back to the button', () => {
    render(<AddMenu onAdd={() => undefined} />)
    const trigger = screen.getByRole('button', { name: '+ Add' })

    open()
    expect(document.activeElement).toBe(screen.getByRole('dialog'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    open()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
})
