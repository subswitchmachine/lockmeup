/**
 * The patch notes shown in the header's "Patch notes" modal, newest first, and
 * the flag that drives the "unread" dot next to it.
 *
 * Only major changes get an entry: a new task or feature, a change in how
 * something behaves, a fix for a bug users could have run into. Leave out
 * cosmetic and minor changes, because every new entry lights the dot again.
 *
 * To announce a change, add an entry at the top with a new `id`. Ids are stored
 * on users' devices, so never change or reuse one. Entries that share a date are
 * shown under one heading (`patchNotesByDay`), so a second release in a day
 * still gets its own entry and its own id.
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
    id: '2027-01-01-bots',
    date: '1 January 2027',
    changes: [
      {
        title: 'Bots: let someone else set the session',
        detail:
          'The new "Ask a bot…" button hands the design to one of ten characters: a Gambler (who likes games of chance), a Drill Sergeant (drills of skill, over and over), a Puzzler (puzzles, with little hidden), a Tease (waiting and surprises), a Monk (waiting and stillness), a Warden (hard games, strictly set), a Softie (gentle games and easy puzzles), a Gremlin (anything at all), a Punisher (lines and drills where every slip costs you) and a Jester (quick games and little surprises). Those are what each likes best, not all it will set: any of them may give you any task. You say about how long the session should be and pick one. The session comes back sealed: you see what is in it only as you do it. The time you ask for is a suggestion: some bots keep close to it, some let you off early and some run well over, and none of them says which. Set a max session time if you need a sure way out. Each bot is in a mood that changes what it feels like setting, how strict it is and for how long. A mood is never named: what the bot says on its card is the only hint, and the Tease can\'t be trusted even on that. A mood lasts until you lock that bot\'s session, or for twelve hours if you don\'t. You choose whether the bots are women, men or neither, which changes their names. A session you don\'t want can be sent back, and your own design is there again once the bot\'s session is sent back or locked.',
      },
    ],
  },
  {
    id: '2027-01-01-slots-points',
    date: '1 January 2027',
    changes: [
      {
        title: 'Slot machine: points in place of jackpots',
        detail:
          'The slot machine now plays to a point goal. Every picture on the wheels carries a symbol, and all faces of one symbol show the same picture. Three of a symbol pay, two pay a little, and a seven is worth twenty times a cherry. A key is wild and three keys are the jackpot. A skull voids the line and costs points, and three skulls take a large share of your score. Wins in a row pay double, then triple. You choose the goal and build the wheel: how many faces each symbol has, by hand or starting from one of three wheels (kind, fair and cruel, which differ in their skulls). You also choose whether a key that lands stays put for the next spin, and whether three skulls take half your score or all of it. The goal can be as high as you like, but not so high that the skulls on the wheel would keep it out of reach for good: the editor says how far a wheel gets. The Pays button on the machine lists what every line is worth. A spin is now saved before the wheels move, so reloading cannot undo it.',
      },
      {
        title: 'Slot machine: sessions and designs from before',
        detail:
          'A session locked with the old slot machine carries on with it, jackpots and all. A saved design or a share code with an old slot machine is given the point goal that takes about as long.',
      },
    ],
  },
  {
    id: '2026-12-31-estimate',
    date: '31 December 2026',
    changes: [
      {
        title: 'A time estimate in every task editor',
        detail:
          'Every task editor now shows an estimated time under its settings, worded the same way for every task, and it follows the settings as you change them. A wait shows the time it is set to. Hold, hold still, tap and sequence show the least they can take, since a slip adds to it. The puzzles and games show a typical run, as a spread when a setting is a random range. The games of chance also say what the time is made of: the spins, hands, tickets, boards or rounds to expect, and the odds.',
      },
    ],
  },
  {
    id: '2026-12-31-blackjack',
    date: '31 December 2026',
    changes: [
      {
        title: 'New task: Pig',
        detail:
          'A dice game of pushing your luck, played in rounds until you have won a set number; the number can be a random range. Every roll of 2 to 6 goes into the pot. You can bank the pot at any time, which adds it to your score and ends the turn, but a 1 empties the pot and ends the turn too. A round is won once your score and the pot together reach the target, and lost when the turns run out first. You choose how many turns a round has and how hard it is, which sets the target, and the task editor shows how many rounds to expect. An image from your pools lies behind the table and clears as the points come in. Every roll is fixed before you see it, so reloading the page does not roll again.',
      },
      {
        title: 'New task: Fog maze',
        detail:
          'A maze lies over a photo from your pools, hidden in fog. You can see only the passages within two steps of you, and the photo shows wherever the fog has lifted. Find the way out with the arrow keys or the buttons under the maze, or on a touch screen by swiping over the maze: a short swipe is one step, and a longer one walks on. You choose how big the maze is, as a fixed size or a random range. The maze can also hide up to five keys, and the way out then stays locked until you have picked up every one. For a harder maze, the fog can close in again behind you. Your progress is kept if the page reloads, and the maze stays the same.',
      },
      {
        title: 'New task: Minesweeper',
        detail:
          'Clear boards of hidden mines until a set number of them are done; the number can be a random range. An image from your pools lies under each board and shows through the squares you open. An open square shows how many of the squares round it are mined. Tap a square to open it, and flag one with the Flag button or a right click. Tapping a number opens the squares round it once that many are flagged. Hitting a mine loses the board and a new one is dealt, though you can set a board to survive up to three mines. You choose the size of the board and how many mines it has, and the task editor shows how many boards to expect. Every board starts with an area already open, and a board is fixed before you see it, so reloading the page brings back the same board as you left it.',
      },
      {
        title: 'New task: Rotate the tiles',
        detail:
          'A photo is cut into square tiles and each one is turned at random. Tap a tile to turn it a quarter turn, until every tile is the right way up. You choose how many tiles there are, as a fixed number or a random range. Tiles too plain to read can carry a small arrow that points up when they are upright. Your progress is kept if the page reloads.',
      },
      {
        title: 'New task: Lights out',
        detail:
          'A grid of lights covers a photo from your pools. Pressing a light switches it and the lights above, below and beside it, and the photo shows wherever a light is out. Put every light out to finish. You choose how many tiles there are and how many presses scramble the puzzle, each as a fixed number or a random range. More presses make it harder, and it can always be solved in as many presses as scrambled it, or fewer. Your progress is kept if the page reloads.',
      },
      {
        title: 'New task: Scratch card',
        detail:
          'Scratch the coating off tickets until a set number of them have won; the number can be a random range. Every ticket has an image from your pools underneath, and hides one or more marks at random spots. On a winning ticket every mark is a key; a losing ticket has one cross. A ticket is settled when the cross turns up or every key has been found, so you cannot tell a ticket by its first scratch. The image of a winning ticket is then shown large; the image of a losing ticket goes blurry. You choose how often a ticket wins, how many marks it hides and how big the coin is, and can limit how fast the coin moves. The task editor shows how many tickets to expect. A ticket is fixed before you see it, so reloading the page brings back the same ticket with what you had scratched off.',
      },
      {
        title: 'New task: Blackjack',
        detail:
          'Play blackjack against the dealer until you have won a set number of hands; the number can be a random range. The aces, tens and face cards each carry their own image from your pools; the cards from 2 to 9 are plain. You can hit, stand, or double on your first two cards: a double takes one more card and counts twice, win or lose. There is no splitting, the dealer stands on 17, and a push counts for nothing. A lost hand either costs nothing or takes a win away, as you choose, and the task editor shows how many hands to expect. A natural blackjack shows its images large for a few seconds. The cards are fixed before you see them, so reloading the page brings back the same hand with the same cards to come.',
      },
    ],
  },
  {
    id: '2026-12-30-design-kept',
    date: '30 December 2026',
    changes: [
      {
        title: 'Your session design is kept',
        detail:
          'The tasks and options you set up are now remembered on this device. They are still there after a reload and after a session has ended, so you can run the same session again or change it. A loaded assignment is kept the same way, until you clear it.',
      },
      {
        title: 'Saved designs load',
        detail:
          'Load in the Saved… panel left you with a single puzzle instead of the design you had saved. It now brings back the tasks and options of that design.',
      },
    ],
  },
  {
    id: '2026-12-30-wheel',
    date: '30 December 2026',
    changes: [
      {
        title: 'New task: Wheel of fortune',
        detail:
          'Spin a wheel a set number of times, then wait out the time it gives you. Each wedge can add time, take time off, multiply the total, grant another spin, or a mix of these. Multipliers apply once, to the final total, so it makes no difference when in the run one lands. You build the wheel in the task editor, or start from the Gentle, Standard or Cruel preset; the editor draws the wheel and shows the wait to expect. A mystery wedge shows "?" until you land on it, and a blind wheel hides every wedge. An optional cap sets the longest wait the wheel can give. Every spin is decided when you lock, so reloading during a spin gives the same result.',
      },
      {
        title: 'Wait: reloading no longer restarts the timer',
        detail:
          'A wait used to start again from the top whenever the page reloaded. It now remembers when it began and carries on from there, so the time also keeps running while the page is closed.',
      },
      {
        title: 'Wait: needs a time checked online',
        detail:
          'A wait now starts and ends only on a time that has been checked online, as its warning has always said. Before, a wait begun while the check was failing ran on the clock of your device. If the check fails, the app now tries again every 30 seconds, and as soon as your connection is back, with no reload needed.',
      },
      {
        title: 'Session log survives a reload',
        detail:
          'Reloading the page during a session used to drop the tasks already finished from the log, and could list the remaining ones against the wrong settings. Finished tasks are now kept, and a wait or wheel that ran across a reload is logged with its full time.',
      },
    ],
  },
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

/** One day of patch notes: every change released on that date, newest first. */
export interface PatchNoteDay {
  date: string
  changes: { key: string; title: string; detail: string }[]
}

/**
 * The entries as the modal lists them: neighbours with the same date merged
 * under one heading, in the order given.
 */
export function patchNotesByDay(notes: PatchNote[] = PATCH_NOTES): PatchNoteDay[] {
  const days: PatchNoteDay[] = []
  for (const note of notes) {
    let day = days[days.length - 1]
    if (!day || day.date !== note.date) {
      day = { date: note.date, changes: [] }
      days.push(day)
    }
    note.changes.forEach((c, i) => day.changes.push({ key: `${note.id}:${i}`, ...c }))
  }
  return days
}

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
