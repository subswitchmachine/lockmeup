// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PATCH_NOTES } from '../lib/patchNotes'
import { PatchNotesModal } from './PatchNotesModal'

afterEach(cleanup)

describe('PatchNotesModal', () => {
  it('lists every entry with its changes', () => {
    render(<PatchNotesModal onClose={() => undefined} />)
    expect(screen.getByRole('dialog')).toBeTruthy()
    for (const note of PATCH_NOTES) {
      expect(screen.getByText(note.date)).toBeTruthy()
      for (const c of note.changes) expect(screen.getByText(c.title)).toBeTruthy()
    }
  })

  it('shows each date once, however many entries share it', () => {
    render(<PatchNotesModal onClose={() => undefined} />)
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(new Set(headings).size).toBe(headings.length)
    expect(headings).toEqual([...new Set(PATCH_NOTES.map((n) => n.date))])
  })

  it('closes from the button, the backdrop and Escape', () => {
    const onClose = vi.fn()
    const { container } = render(<PatchNotesModal onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(container.querySelector('.modal-backdrop')!)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
