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
      // Two entries can share a date (two releases in one day).
      expect(screen.getAllByText(note.date).length).toBeGreaterThan(0)
      for (const c of note.changes) expect(screen.getByText(c.title)).toBeTruthy()
    }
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
