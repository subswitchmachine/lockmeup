// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  PATCH_NOTES,
  hasUnseenPatchNotes,
  markPatchNotesSeen,
  patchNotesByDay,
} from './patchNotes'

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

  it('merges neighbouring entries with the same date, keeping the order', () => {
    const c = (title: string) => ({ title, detail: 'd' })
    const days = patchNotesByDay([
      { id: 'c', date: '2 May', changes: [c('five'), c('four')] },
      { id: 'b', date: '2 May', changes: [c('three')] },
      { id: 'a', date: '1 May', changes: [c('two'), c('one')] },
    ])
    expect(days.map((d) => d.date)).toEqual(['2 May', '1 May'])
    expect(days.map((d) => d.changes.map((x) => x.title))).toEqual([
      ['five', 'four', 'three'],
      ['two', 'one'],
    ])
    const keys = days.flatMap((d) => d.changes.map((x) => x.key))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('keeps every change of the real notes', () => {
    const shown = patchNotesByDay().flatMap((d) => d.changes.map((x) => x.title))
    expect(shown).toEqual(PATCH_NOTES.flatMap((n) => n.changes.map((x) => x.title)))
  })
})
