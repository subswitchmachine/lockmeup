/**
 * The patch notes shown in the header's "Patch notes" modal, newest first, and
 * the flag that drives the "unread" dot next to it.
 *
 * To announce a change, add an entry at the top with a new `id`. Ids are stored
 * on users' devices, so never change or reuse one.
 */

export interface PatchNote {
  /** Stable identifier, stored to remember what the user has read. */
  id: string
  /** Release date as shown to the user. */
  date: string
  changes: { title: string; detail: string }[]
}

export const PATCH_NOTES: PatchNote[] = [
  {
    id: '2026-12-30-slots',
    date: '30 December 2026',
    changes: [
      {
        title: 'New task: Slot machine',
        detail:
          'Spin three wheels of images until three keys line up on the middle row. You choose how many jackpots are needed and how many faces each wheel has, and either can be a random range. It is pure luck: every spin has the same odds, and the task editor shows them along with the number of spins to expect. Three matching images show that image large for a few seconds before you can spin again, and do not count. Jackpots already won are kept if the page reloads.',
      },
    ],
  },
  {
    id: '2026-12-26-images',
    date: '26 December 2026',
    changes: [
      {
        title: 'More images',
        detail:
          '13 new images have been added to the bundled set used by the jigsaw, sliding, memory, sequence and slideshow tasks.',
      },
    ],
  },
  {
    id: '2026-12-19-stacks',
    date: '19 December 2026',
    changes: [
      {
        title: 'Puzzle: no more testing against a stack',
        detail:
          'Heaping pieces into one stack and dropping a piece beside it used to test that piece against the whole stack at once. A piece with more than three others stacked on it no longer connects to anything. Spread the stack out and it connects as before.',
      },
    ],
  },
  {
    id: '2026-12-19',
    date: '19 December 2026',
    changes: [
      {
        title: 'Puzzle: more backgrounds',
        detail:
          'The "Grey bg" button on the jigsaw is now a Background menu with 14 colours and five optional patterns (dots, grid, stripes, checks and diamonds). The pattern moves and zooms with the board. Your choice is remembered on this device, so the next puzzle starts with the same background.',
      },
    ],
  },
  {
    id: '2026-12-07',
    date: '7 December 2026',
    changes: [
      {
        title: 'Hidden lengths are really hidden',
        detail:
          'When a task hides its timer or repetition count, it no longer shows a progress bar or ring filling up, which gave away roughly how much was left. This covers the typing, tap, hold and hold-still tasks. The typing task now counts the lines you have written, with no total.',
      },
      {
        title: 'Steady hand: zooming no longer makes it easier',
        detail:
          'The corridor used to stay the same width while the path shrank when you zoomed the page in or made the window smaller. It now scales with the path. On phones and small windows the corridor is narrower than it used to be.',
      },
      {
        title: 'Steady hand: one touch, one penalty',
        detail:
          'Touching the wall could be punished a second time if you pressed again, or simply waited, before moving back onto the path. Each touch now counts once.',
      },
    ],
  },
]

const KEY = 'lockmeup:patch-notes-seen'

/** True when the newest entry is one this device hasn't opened the notes for. */
export function hasUnseenPatchNotes(): boolean {
  if (PATCH_NOTES.length === 0) return false
  try {
    return localStorage.getItem(KEY) !== PATCH_NOTES[0].id
  } catch {
    // Storage unavailable: we could never clear the dot, so don't show it.
    return false
  }
}

export function markPatchNotesSeen(): void {
  if (PATCH_NOTES.length === 0) return
  try {
    localStorage.setItem(KEY, PATCH_NOTES[0].id)
  } catch {
    // Nothing to do — see above.
  }
}
