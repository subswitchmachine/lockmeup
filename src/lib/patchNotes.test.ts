// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { PATCH_NOTES, hasUnseenPatchNotes, markPatchNotesSeen } from './patchNotes'

beforeEach(() => localStorage.clear())

describe('patch notes', () => {
  it('has unique ids', () => {
    const ids = PATCH_NOTES.map((n) => n.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('is unseen until marked, then seen', () => {
    expect(hasUnseenPatchNotes()).toBe(true)
    markPatchNotesSeen()
    expect(hasUnseenPatchNotes()).toBe(false)
  })

  it('is unseen again when a newer entry than the stored one exists', () => {
    localStorage.setItem('lockmeup:patch-notes-seen', 'some-older-id')
    expect(hasUnseenPatchNotes()).toBe(true)
  })
})
