# CLAUDE.md

## Project overview

lockmeup is a browser-only self-locking commitment device. The user designs a task session, photographs a lock combination, and the photo is encrypted and hidden until every task is complete. No backend — everything lives in IndexedDB and Web Crypto.

## Commands

```bash
npm run dev        # Vite dev server with HMR
npm run build      # tsc -b && vite build
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit (type-check without emitting)
npm test           # Vitest, single run (npm run test:watch to watch)
npm run preview    # serve the production build
```

## Architecture

### Three phases (all in App.tsx)

1. **Design** (`pendingLock === null`, lockbox not loaded) — `FlowBuilder` lets the user build a task flow. Flow-design state is owned by App (through `useFlowDesign`) so it survives the round-trip to phase 2 and back; the hook also saves it to localStorage, so it survives a reload and a finished session.

2. **Capture** (`pendingLock !== null`) — camera view + auto-capture. `useAutoCapture` watches for stillness and triggers a burst. After the burst the user reviews frames and clicks "Lock away", which encrypts and stores everything.

3. **Locked / Revealed** — driven entirely by `useLockbox`. If frames are `null` the lock is active and `TaskRunner` renders the current task. Once all tasks complete (or `maxTotalMs` elapses), `useLockbox` decrypts the frames and `RevealedPanel` shows them.

PreviewScreen (try a task without locking) is a full-screen takeover rendered before these three phases are checked. `AboutModal` describes the app; it opens by itself on a first visit (flag in localStorage via `aboutSeen.ts`) and again from the header's About button. `PatchNotesModal`, next to it, lists the entries in `src/lib/patchNotes.ts`; a green dot shows on its button until the newest entry has been opened. **Add an entry there for a major change only** (new `id`, at the top): a new task or feature, a change in how something behaves, or a fix for a bug users could have run into. Cosmetic and minor changes get no entry, because each new entry lights the dot again.

### Key files

| File | Purpose |
|------|---------|
| `src/App.tsx` | Phase router, owns flow-design state |
| `src/hooks/useLockbox.ts` | Loads IndexedDB record, advances task progress, triggers reveal |
| `src/hooks/useFlowDesign.ts` | The flow builder's state; restores it from and saves it to localStorage |
| `src/hooks/useAutoCapture.ts` | Camera burst logic, settle detection |
| `src/hooks/useCamera.ts` | `getUserMedia` wrapper |
| `src/lib/tasks.ts` | All task types: `TaskDraft` (editor), `TaskSpec` (runtime), `FlowItem` (flow builder), `expandFlow()` |
| `src/lib/lockStore.ts` | IndexedDB read/write, AES-GCM encrypt/decrypt via `crypto.ts` |
| `src/lib/shareConfig.ts` | Share code encode/decode (base64 + rot13 obfuscation, not encryption) |
| `src/lib/currentDesign.ts` | The design being worked on, in localStorage (`lockmeup:current-design`) |
| `src/lib/savedDesigns.ts` | Named designs the user saved from the Saved… panel |
| `src/lib/bots.ts` | Bots: who they are, their moods, the time they aim for, and building a sealed session from a seed |
| `src/lib/botPrefs.ts` | What is remembered about the bots in localStorage (`lockmeup:bots`): their gender, the time last asked for, the mood each is in |
| `src/lib/trustedTime.ts` | External time fetch to resist clock manipulation |
| `src/lib/patchNotes.ts` | Patch notes entries and the seen flag (localStorage) |
| `src/lib/estimate.ts` | The time estimate every task editor shows: `estimateTask()` for any draft, and the rules of thumb for the tasks of skill |
| `src/lib/puzzleImages.ts` | Registry of bundled images used by puzzle tasks |
| `src/lib/slots.ts` | Slot machine: the machines and what they pay, judging a line, playing a spin, reading a saved game, the editor's estimate, wheel geometry |
| `src/lib/slotsLegacy.ts` | The first slot machine's rules, kept for locks made with it |
| `src/lib/wheel.ts` | Wheel of fortune: building a wheel, drawing spins, totals, geometry, the editor's estimate |
| `src/lib/blackjack.ts` | Blackjack: cards, hand values, playing a hand out of a shoe, what a hand is worth, the editor's estimate |
| `src/lib/scratch.ts` | Scratch card: drawing a ticket, the grid that records what is scratched off, finding marks, the coin's speed limit, the editor's estimate |
| `src/lib/mines.ts` | Minesweeper: dealing a board, opening and flagging squares, where a board stands, reading a saved play, the editor's estimate |
| `src/lib/rotate.ts` | Rotate the tiles: the grid for an image, the starting turns, reading saved turns |
| `src/lib/lights.ts` | Lights out: the grid for an image, pressing a light, scrambling a puzzle, reading saved lights |
| `src/lib/pig.ts` | Pig: rolling and banking, where a round stands, the odds of a round, the target for a difficulty, the editor's estimate |
| `src/lib/maze.ts` | Fog maze: the grid for an image, building a maze from a seed, what can be seen, finding a way, stepping, reading saved progress |
| `src/lib/flatTiles.ts` | Finds the near-uniform tiles of an image, for the sliding and rotate puzzles' hints |
| `src/components/TaskEditor.tsx` | Modal editor for a single `TaskDraft` |
| `src/components/FlowBuilder.tsx` | Full flow design UI: task list, pools, loops, share/import |
| `src/components/BotPicker.tsx` | The dialog a session is asked of a bot in |
| `src/components/TaskRunner.tsx` | Renders the current live task from a `TaskSpec` |
| `src/components/TimedWait.tsx` | The countdown shared by the `wait` task and the wheel of fortune |

### Data model

```
FlowItem[]          — what the user designs (drafts with ranges, pools, loops)
     ↓ expandFlow() at lock time
TaskSpec[]          — concrete runtime values (randomness resolved)
     ↓ encrypted + stored in IndexedDB
EncryptedRecord     — { iv, data (encrypted frames+tasks), tasks (plaintext), completedCount, options }
```

`TaskDraft` and `TaskSpec` are separate union types. Drafts have `min/max` ranges; specs have resolved single values. `draftToSpec()` in `tasks.ts` resolves a draft to a spec.

### Security model

- Frames are encrypted with AES-GCM (key derived by Web Crypto, stored in IndexedDB alongside the ciphertext — this is a commitment device, not a secret store).
- Task specs and `completedCount` are stored **plaintext** so the locked UI can render the current task without decrypting the frames.
- Task completion is client-side. A user with DevTools can advance `completedCount` manually. The About modal acknowledges this.
- Share codes use base64 + rot13 — obfuscation to prevent casual reading, not security.

### Two clocks (IMPORTANT)

Never measure a duration across both of these — that was a real bug (a session
finished in seconds reported 18 minutes).

- **Trusted time** (`trustedNow()`, `StoredLock.lockedAt`, `useLockbox.now`) —
  *enforcement only*: the `maxTotalMs` deadline and timed waits (`TimedWait`). It
  resists an OS clock set forward, but it can be unavailable (offline → `null`) or
  wrong (a provider with a bad clock), so it must never appear in something the
  user reads as elapsed time.
- **Device clock** (`Date.now()`, `StoredLock.wallLockedAt`, `useLockbox.wallNow`,
  `unlockedAt`) — *display only*: the "Locked for" header and everything in
  `TaskLog` / `SessionLog`. Always consistent with itself; tampering with it only
  distorts the user's own log, never the unlock gate.

`wallLockedAt` is optional — records written before it existed fall back to
`lockedAt`. `syncTrustedTime()` queries its sources in parallel and takes the
**median**, so one provider with a skewed clock can't poison the anchor.

`useLockbox.now` is trusted only once `timeVerified` is true; until then it is
the device clock, good for showing a countdown and nothing else. A timed wait
therefore **holds** without verified time: `TimedWait` neither starts nor ends
one. Don't let a wait fall back to the device clock — its start is saved, so
that would let it be ended by going offline, setting the clock forward and
reloading. While a lock is active and unverified, `useLockbox` retries the sync
every `TIME_RETRY_MS` and on the browser's `online` event.

`TimedWait` saves two starts through `taskProgressStore`: `waitStart` (trusted,
decides when the wait ends) and `wallStart` (device clock, only for the session
log's duration). A reload carries on with the same wait.

### Session log across reloads

`useLockbox` saves `taskResults` through `taskProgressStore` (key
`<lockedAt>:results`) after every task and restores them on load, before the
lock is shown. Each result carries the `index` of its task, and `SessionLog`
pairs a result with `tasks[result.index]`. Results from older versions have no
`index` and are paired in order, so keep that fallback. A task that can run
across a reload (the wait, the wheel, the slot machine, blackjack, the scratch card, minesweeper, rotate the tiles, lights out, pig, the fog maze) reports its own elapsed time to
`TaskRunner`, because the start `TaskRunner` takes at mount is lost with the page.

### Backward compatibility (IMPORTANT)

This app is **live**, and a lock can stay active for days. A user may refresh into a newer deployed version while a lock from an older version is still in IndexedDB. **Updates must never break the ability to open or complete an existing lock.** Concretely:

- Never delete or destructively migrate the lock store. The `onupgradeneeded` in `lockStore.ts` predates real users; bumping `DB_VERSION` to drop the store would orphan live locks. Add fields, don't remove or rename them.
- Treat `EncryptedRecord` / `StoredLock` (and `TaskSpec`, `LockOptions`) as append-only. Make new fields optional and tolerate their absence — see `migrateOptions()` in `useLockbox.ts`, which backfills defaults for records written by older versions.
- The runtime must render any `TaskSpec` shape an older version could have stored. Don't change the meaning of existing fields; introduce a new variant/field instead.
- Custom images live in their own IndexedDB DB (`combo-custom-images`); the same rule applies — a locked session resolves `imageId`s against whatever is stored, so don't drop or re-key that store.

- **Drafts are stored too.** The design being worked on is saved after every change (`currentDesign.ts`), and named designs sit in `savedDesigns.ts`, so a `TaskDraft` can be read back months after it was written. Both come back through `normalizeFlow()` in `tasks.ts`, which fills any field a draft lacks from `newDraft(kind)` and drops a task whose kind it doesn't know. So give every new draft field a default in `newDraft()`, and don't change the meaning of an existing one.

When in doubt, write a record with the old code path and confirm the new code can still open and complete it.

### Canvas-based tasks

`SteadyTask`, `HoldTask`, and `TapTask` use a `requestAnimationFrame` loop with `useRef` for all mutable render state. Avoid converting those refs to `useState` — the RAF loop reads them directly each frame and React re-renders would cause jank.

`SteadyTask` specifically:
- Path geometry is normalised `[0,1]×[0,1]` then scaled to canvas pixels each frame (handles resize)
- `progressRef` tracks 0→1 along the path; only forward movement counts
- `activeRef` prevents teleport: a drag session only contributes once it starts within `wallDist` of the current frontier
- `wallDist = hw - probeR` — collision is edge-of-circle, not pointer centre
- Corridor width scales with the canvas (`corridorHalfWidth()`), so zooming or shrinking the window can't widen it relative to the path
- `outRef` punishes a wall touch once per excursion: it re-arms only when the pointer is back inside the corridor

### Slot machine

`SlotsTask` is pure luck: three wheels, one line across the middle row, and a point goal. The maths lives in `src/lib/slots.ts`:
- Every face of a wheel has a symbol: five that pay (cherry, bell, star, diamond, seven, worth more in that order), a key and a skull. **How many faces each symbol has is the user's to set** (`SlotFaces`, 0–12 of a symbol and 24 on a wheel at most, held to that by `clampFaces`). The editor offers three presets to start from (kind, fair, cruel: 16 faces, rarer symbols worth more, and one, two or three skulls). **Every face of one symbol shows the same picture**, so the spec holds seven pictures, one per symbol in the order of `SLOT_SYMBOLS` (never change that order). A badge on the face names the symbol, because a small pool makes symbols share a picture
- A line pays for three of a symbol or for two anywhere on it (`judgeLine`). The key is wild, and three keys are the jackpot. Any skull voids the line and costs points; three take half the score, or all of it when the task is set that way (`takeAll` in the draft, `bust` in the rules; the cruel preset sets it). The score never goes below zero
- Wins in a row multiply: ×2 for the second, ×3 from the third (`slotMultiplier`). A spin that pays nothing starts the run again. Losses are never multiplied
- With sticky keys, a key that has just landed is held for one spin (`SlotGame.held`), unless it made the jackpot
- **A machine is its rules** (`SlotRules`: the faces on a wheel and every pay), built by `draftRules()` at lock time and stored in the spec. The task plays by the stored rules alone, so changing a number in `slotRules` never changes a lock in progress
- A preset without sticky keys has a second key on each wheel in place of a cherry (`presetFaces`), which makes it take about as many spins: a test holds the two within a quarter of each other. In the editor, switching sticky keys swaps a wheel that is still a preset for that preset's other form, and leaves a wheel of the user's own alone
- **The goal is free, and a long lock is fine; a goal the wheel can't get to is refused** (`slotsProblem`). Three skulls take a share of the score, so a score climbs to where the wheel loses points as fast as it pays and stays about there: a goal past that level isn't further off, it is never reached. `slotReach` finds the level: what three runs in four reach within `REACH_SPINS` (20,000, many hours of spinning), found by playing the machine with a seeded generator and kept per rules. A wheel without skulls never loses a point, so it takes any goal the field does (`SLOT_MAX_GOAL`). Don't turn the reach into a cap on how long a lock may be
- The editor won't save a goal past the wheel's reach and says how far the wheel gets; it never rewrites the goal that was typed. A wheel of nothing but skulls has a reach of 0 and can't be saved at all. Drafts arrive through share codes, so `draftRules` swaps a wheel with no reach for the fair preset and `draftToSpec` brings the goal down to the reach (`clampGoal`): a lock must be one that can end. The flow summary and the estimate go by the goal as it will be played
- The estimate and the reach both play their spins through `quietSpin`, which shares `lineChange` with `playSpin`, so they can't drift apart from the game
- **Save, then show.** A spin is drawn, played and saved before a wheel moves (`spin` in `SlotsTask`), so a reload mid-spin brings back its result and can't dodge a skull. The progress saved is the whole `SlotGame` (`{ score, spins, streak, faces, held }`) plus `wallStart`; `readGame` drops a hold that can't be true
- The wheels follow the canvas-task pattern: animation state in refs, strip transforms written straight to the DOM each frame. A timer shows the result, so a hidden tab (where `requestAnimationFrame` stops) still settles
- What a spin did to the score pops up large over the row above the line (`.slots-gain`, green for a win, red for a loss) and stays until the next spin; the status line says it in words. Under a picture shown large, the points close the caption in large figures
- The score is a bar down the right of the wheels (`.slots-meter`), filling from the bottom toward the goal, with the figures in the header above it. When the goal is hidden (`hideTarget`) there is no bar: how full it is would give the goal away
- Each wheel gets an order of its own in which no two faces of one symbol are neighbours (`wheelOrder`), since they look alike
- The last wheel runs on when the others promise a line worth `SLOT_TEASE_POINTS` or more (`promised`). Theatre only: its face was drawn with the others
- **What a machine pays is told in one place** (`SlotPays`, from the rules): the table of symbols and the rules under it. The machine shows it behind its Pays button, and the task editor folded away under the wheel ("What the wheel pays"), where it follows the settings as they change. A symbol the wheel doesn't have is left out
- Where the stage is wide enough for both, the pays stand to the right of the wheels at a glance (`SlotPaysBrief` in `.slots-side`, shown by a container query on `.slots`, so it is always in the page; `.slots-side-balance` is an empty block of the same width on the left, which keeps the machine in the middle of the stage): each line as its symbols and what it is worth, with no words. Keep it that bare; the rules in words are behind Pays
- Three of a kind and the jackpot show the symbol's picture large for `SHOWCASE_MS`, which can't be skipped. A result that reaches the goal is held (`CELEBRATE_MS`, or the picture's time) before the task ends
- The editor's estimate (`slotOdds`) plays the machine with a seeded generator until it has enough spins to go by, and is kept per rules and goal. It counts the time the pictures are up
- Spins go in the session log through the optional `TaskResult.spins`. The task's start on the device clock (`wallStart`) is saved with the game, for the log's duration

**The first slot machine is still in the code, for locks made with it.** It counted jackpots (three drawn keys) on wheels of a chosen size. A spec with `jackpots` and no `rules` runs `SlotsLegacyTask` on `src/lib/slotsLegacy.ts`, which are frozen: don't build on them, and don't remove them while such a lock could still be open. `TaskRunner`, `PreviewScreen` and the session log tell the two apart with `'rules' in spec`. The flow builder and the log name a machine from its rules (`slotsSummary`): the preset it matches, or a custom wheel. A draft of the old kind (`minJackpots`, `minFaces`) is turned into a point goal of about the same length by `upgradeDraft()` in `tasks.ts`, on its way through `normalizeFlow()`.

### Wheel of fortune

`WheelTask` spins a wheel a set number of times, then waits out the total in a `TimedWait`. The maths lives in `src/lib/wheel.ts`:
- A wedge can add time (negative takes it off), multiply, grant another spin, or any mix. The wait is the time added up (floored at zero as each wedge lands) times every multiplier landed on: **multipliers apply once, to the final total**, so their order never matters. There is no ×0, and `clampMultiplier` won't let a share code bring one in
- **Every landing is drawn at lock time** and stored in the spec's `landed`, extra spins from "spin again" included. A spin only animates the next entry. Drawing at spin time would let a reload mid-spin draw again, and here every result counts. The only progress saved is how many spins are done (`{ spun, wallStart }`); the wait's start goes under `<persistKey>:wait`
- The editor's rows (`WheelSegmentDraft`, each with a `copies` count) become wedges through `buildWheel`, which spaces a row's copies round the wheel and is deterministic, so the editor's preview matches the locked wheel. It also clamps everything, because drafts arrive through share codes: 2–24 wedges, up to 50 spins (100 with extras), and a ceiling on the wait
- Mystery wedges show "?" until landed on; a blind wheel marks every wedge as mystery
- The editor's estimate (`estimateWheel`) plays the wheel a few thousand times with a seeded generator, so it is stable between renders
- The wheel follows the slot machine's pattern: rotation in a ref, transform written straight to the DOM each frame, and a timer banks the landing so a hidden tab still settles
- Hide modes: hide-random hides the spins left when the count was a range; hide-all also hides the running total, the past landings and the countdown. Each landing is still announced

### Blackjack

`BlackjackTask` is blackjack against the dealer until a set number of hands is won. The maths lives in `src/lib/blackjack.ts`:
- A card is a number 0–51, with its rank and suit as text in the corners. Only the aces, tens and face cards carry a pool image, one of their own per rank and suit (`cardImage`): the spec holds up to 20, picked at lock time, and they repeat when the pool is smaller. A low card (2 to 9) is plain, with its rank and suit large in the middle. The card back is drawn, like the slot machine's key
- The rules: hit, stand, or double on the first two cards (one more card, and the hand counts twice, win or lose). No split. The dealer checks for blackjack first and stands on every 17. A natural counts as one win, a push as nothing
- A loss costs nothing (`'none'`) or a win (`'lose-win'`, floored at zero). `lossMode()` reads anything else as `'none'`, and `clampWins` holds the target to a ceiling that depends on the mode, because drafts arrive through share codes and the hands needed grow fast when a loss costs a win
- **A hand is a function of the shoe, where it starts and the player's actions** (`replayHand`). The progress saved is `{ won, hands, shoe, pos, actions }`, where `won` and `hands` leave out the hand on the table. That hand's result is worked out from the cards each time, so it can't be counted twice
- **Save, then show.** A new shoe is saved before its first card is dealt, and each action before the card it turns over is shown (`commit` in `BlackjackTask`). A reload therefore brings back the same hand with the same cards to come. Don't draw a card at the moment it is needed: that would let a reload swap a bad card
- Cards go down on timers (`revealSteps`), not on the animation, so a hidden tab still plays the hand out
- The task opens with a hand being dealt: the first hand deals itself once the saved game has been read, and Deal is only for the hands after it. A hand restored from before a reload is left as it stood
- A natural ends the hand before the player has made a move, so it is told in two beats: the table holds with the hand named and its two cards lit (`BJ_NATURAL_MS`), then its images come up large under a "Blackjack!" heading, each with its card's index (`BJ_SHOWCASE_MS`). Neither can be skipped
- The editor's estimate plays basic strategy over 40,000 hands with a seeded generator for the odds of a hand (`handOdds`, kept per shoe size), then solves for the hands needed (`expectedHands`)
- Hands played go in the session log through the optional `TaskResult.hands`. The task's start on the device clock (`wallStart`) is saved with the game, for the log's duration

### Scratch card

`ScratchTask` is a run of scratch tickets until a set number have won. The maths lives in `src/lib/scratch.ts`:
- A ticket is a pool image under a coating, with marks hidden at random spots. Every ticket hides the same number of marks (1–5). On a winning ticket they are all keys; **a losing ticket has exactly one cross**. It is lost when the cross is found, and won once every mark is found on a ticket with no cross. So a ticket can't be read off its first scratch: the mark that decides it may be anywhere
- The key and the cross sit on the same gold disc and differ only in the glyph, so a sliver seen through a scratch doesn't tell them apart by colour. A mark counts as found once 75% of it is uncovered (`MARK_FOUND`). A mark is small (`MARK_R`, under 4% of the ticket's width across) and must stay smaller than the smallest coin
- The coin comes in three sizes (`SCRATCH_COIN`: large, medium, small), set per task. `scratchCoin()` reads anything unknown as large, the biggest. The ticket passes the coin's and the mark's widths to the stylesheet as `--scratch-coin` and `--scratch-mark`
- **The coating is a grid of cells** (120 × 168, `newGrid`), a cell cleared or not, held in a ref. The canvas is drawn from the grid and never read back; marks are found by it; it is what gets saved (`packGrid`). Lengths in the maths are in ticket widths, so the ticket's size on screen never matters
- **Save, then show.** A ticket (where its marks are, which is the cross) is drawn and saved before it is in the page at all, the first one included. The progress saved is `{ won, tickets, ticket, grid }`, where `won` and `tickets` leave out the ticket on the table: its result is worked out from the ticket and the grid each time, so it can't be counted twice. The grid is saved at the end of each stroke and the moment a ticket settles
- A lost ticket's image goes blurry as its coating lifts (in the stylesheet, off the ticket's `loss` class; the marks stay sharp). A won ticket is told in two beats, like a natural at blackjack: the ticket holds with its coating off and its keys lit (`SCRATCH_WIN_MS`), then its image comes up large over the whole task under a "Winner!" heading (`SCRATCH_SHOWCASE_MS`). Neither can be skipped, and the next ticket waits for them. A win restored after a reload is left as it stood
- The speed limit (`SCRATCH_SPEED`, in ticket widths a second) gives the coin a place of its own: it is set down at the first touch, then travels toward the pointer no faster than the limit, scratching as it goes, and stays put between strokes. Don't let it jump to a new touch: tapping around the ticket would then beat the limit. Only one pointer scratches at a time
- A draft arrives through share codes, so `draftToSpec` clamps the wins, the odds (`oneIn`, 1–50) and the marks, `scratchSpeed()` reads an unknown speed as no limit, and `scratchCoin()` an unknown size as large
- Tickets take the spec's images in turn (up to 40, picked at lock time) and go round again
- Tickets scratched go in the session log through the optional `TaskResult.tickets`. The task's start on the device clock (`wallStart`) is saved with the game, for the log's duration

### Minesweeper

`MinesTask` is a run of minesweeper boards until a set number are cleared. The rules live in `src/lib/mines.ts`:
- A board is a pool image under a grid of covered squares. An open square shows how many of its neighbours are mined and lets the image through; a cleared board lifts off its image altogether. Covered squares have no gaps between them, so the image can't be seen early
- The spec holds the layout as plain numbers (`cols`, `rows`, `mines`), worked out at lock time from the draft's size and density (`minesLayout`). `clampLayout` holds them to a board that can be dealt, and `minesSize()` / `minesDensity()` read anything unknown as medium / normal, because drafts arrive through share codes
- **A board is dealt with an area already open.** `newBoard` keeps one square and its neighbours clear of mines, then starts play from the board's largest clear area (`bestStart`). So the first move is never a gamble, and no mine is ever placed after a tap
- **A board is a function of its mines and the play** (`MinesPlay`: the squares open, flagged and hit). The progress saved is `{ won, played, errors, board, play }`, where `won`, `played` and `errors` leave out the board on the table: its result is worked out from the board and the play each time (`boardOutcome`), so it can't be counted twice. `readPlay` drops anything in a saved play that can't be true of its board
- **Save, then show.** A board is saved before it is in the page, the first one included, and a move that can uncover something (`dig`, `chord`) is saved before what it uncovered is shown (`commit` in `MinesTask`). A flag uncovers nothing, so it is shown at once and saved after. While a move is being saved the next one is ignored
- Tapping an open number opens the squares round it once as many of them are flagged or hit as it shows (`chord`). A wrong flag makes that hit a mine
- A board survives `lives` mines (0–3) and is lost at the next; a mine that was hit stays in view and counts as marked. A lost board shows the mines left and any wrong flags, and a new one is dealt on the next image
- The mines hit, over every board, are the task's `errors` in the session log. The task's start on the device clock (`wallStart`) is saved with the game, for the log's duration
- The editor's estimate (`minesOdds`) plays 300 boards per layout with a seeded generator and a solver that only guesses when no number proves a square, and is kept per layout

### Rotate the tiles

`RotateTask` cuts an image into square tiles, each turned by a number of quarter turns; a tap turns a tile clockwise, and the puzzle is solved once every tile is upright. The helpers live in `src/lib/rotate.ts`:
- The grid comes from the image when the task runs, like the sliding puzzle's: `size` tiles on the shorter side (2–12), and as many on the longer as the image's shape calls for (`rotateGrid`)
- Turns are counted up and never wrapped while the task runs, so a tile always turns the same way on screen; they are saved as 0–3
- Nothing is hidden, so there is no save-then-show here. The turns are saved after every tap (`{ cols, rows, turns, wallStart }`) only so a reload doesn't cost the work done; turns saved for another grid are ignored
- A tile's label must not say whether it is upright: that would solve the puzzle for anyone who reads it
- With the assist on, a near-uniform tile (`detectFlatTiles`, shared with the sliding puzzle) carries an arrow that points up when it is upright

### Lights out

`LightsTask` covers an image with a grid of lights; pressing one switches it and the lights above, below and beside it, and the puzzle is solved once every light is out. A tile shows its part of the image only while its light is out. The helpers live in `src/lib/lights.ts`:
- The grid comes from the image when the task runs, like the rotate puzzle's: `size` tiles on the shorter side (3–8), up to 12 on the longer (`lightsGrid`)
- **A puzzle is made by pressing lights on a dark board** (`scrambleLights`), so it can always be solved, in as many presses or fewer. The spec's `presses` is the difficulty: how many different lights are pressed. It is held to half the board's lights (`maxScramble`), because pressing every light is one fixed pattern, not a random one. On some boards a set of presses cancels out, so a scramble that comes out dark is drawn again
- The presses that made the puzzle are shown as "can be done in N", and hidden by hide-random when the count was a range
- Nothing is hidden, so there is no save-then-show here. The progress saved after every press is `{ cols, rows, lit, goal, taken, wallStart }`; lights saved for another grid are ignored

### Pig

`PigTask` is the dice game Pig, played in rounds until a set number are won. The rules and the odds live in `src/lib/pig.ts`:
- Every roll of 2 to 6 goes into the pot. Banking moves the pot to the score and ends the turn; a 1 empties the pot and ends the turn too. A round is won once the score and the pot together reach the target (the pot needn't be banked first), and lost when the turns run out
- **A round has a set number of turns.** Without one there is nothing to push: banking after every roll would risk nothing. On the last turn banking can only lose the round, so the Bank button is off
- The spec holds the round as plain numbers (`target`, `turns`), worked out at lock time. The target is never set directly: it comes from the turns (3–10) and a difficulty (`pigTarget`), as the highest target that perfect play still reaches often enough (`PIG_WIN_SHARE`). So a share code can't bring in a round that can't be won. `pigDifficulty()` reads anything unknown as normal
- `winChance` is exact, not a simulation: it works out the best choice between rolling and banking at every point. The editor's estimate uses it
- **Save, then show.** A roll is drawn and saved before the die shows it (`roll` in `PigTask`), so a reload can't roll again. Banking shows nothing new, so it is shown at once and saved after. While a roll is being saved or shown the next one is ignored
- The die lands on a timer (`PIG_ROLL_MS`), not on its animation, so a hidden tab still settles
- The progress saved is `{ won, played, round, wallStart }`, where `won` and `played` leave out the round on the table: its result is worked out from the round each time (`roundOutcome`), so it can't be counted twice
- A pool image lies behind the table, one per round (up to 20, picked at lock time). It is blurred by `--veil`, which falls from 1 to 0 as the score and the pot approach the target, and a won round lifts everything off it
- Rounds played go in the session log through the optional `TaskResult.rounds`. The task's start on the device clock (`wallStart`) is saved with the game, for the log's duration

### Fog maze

`MazeTask` lays a maze over an image and hides it in fog; the player sees only the passages within two steps (`MAZE_SIGHT`), and the image shows wherever the fog has lifted. The way out opens once every key has been picked up. The helpers live in `src/lib/maze.ts`:
- The grid comes from the image when the task runs, like the rotate puzzle's: `size` cells on the shorter side (4–16), up to 24 on the longer (`mazeGrid`)
- **A maze is a function of its seed and its grid** (`buildMaze`). The spec holds only the seed, drawn at lock time, so a reload always brings back the same maze whatever was saved. **Never change what a seed gives**: that would move the walls under a lock in progress. A test pins two mazes for this
- Every cell can be reached from every other by exactly one route. The way out is the cell furthest from the start. Keys (0–5) go to dead ends out of sight of the start while there are any
- Nothing is drawn while the task runs, so there is no save-then-show here. The progress saved after every step is `{ cols, rows, at, seen, found, moves, wallStart }`; `readProgress` ignores progress saved for another grid and drops a key the maze doesn't have
- With `forget`, the fog closes in again on everything out of sight, so `seen` is only what is in sight. Keys picked up are kept
- The player moves a step with the arrow keys, W A S D or the buttons under the maze. On a touch screen a swipe over the maze does the same: a step for every `MAZE_SWIPE_PX` the finger travels (`swipeDir`), so a flick is one step and a longer drag walks on. Where the finger comes down doesn't matter, and a cell does nothing when tapped
- A cell's label says "fog" and nothing else while the fog is on it: it must not tell what is under it
- Hide-random hides how many keys the maze holds when the count was a range. The line above the maze then doesn't say whether there are keys at all
- The walls of every cell in sight are drawn as one SVG path over the board, a light line under a dark one so they read on any image

### Camera / capture

`useAutoCapture` runs a `captureMachine` state machine (idle → settling → captured). It monitors sharpness, brightness, and motion via `imageMetrics.ts`. `DEFAULT_CONFIG` in `captureConfig.ts` controls thresholds and burst count.

The camera preview is mirrored (`scaleX(-1)`) but captured frames use raw pixels.

### Flow builder

`FlowItem` can be a task, a pool (one child drawn at random), or a loop (children repeated N times with optional random repeat count). `expandFlow()` flattens this tree into a flat `TaskSpec[]` at lock time.

The design is saved by `useFlowDesign` on every change and restored at mount:
- It is stored in the share-code encoding, not plain JSON, because a loaded assignment can hide its tasks from the person doing them
- Nothing is saved until the user's own images are registered (`ready`). Before that the registry holds only the bundled pools, and a save would record the user's pools as unknown
- The image pools switched on are saved along with every pool that existed at the time (`knownPools`). That is how `reconcilePools()` tells a pool added since (switched on) from one the user switched off (left off)
- A lock never reads the saved design: it runs from the `TaskSpec[]` in its own record

The `AddMenu` button opens a dialog with every task (and, where allowed, pool and loop) as a large tile in a grid. The grid is sized so that nothing needs scrolling to: five columns on a desktop, smaller tiles in a short window, and two columns of rows on a phone. Check those three when a task is added. The dialog is rendered into the body with `createPortal`, so the list it is opened from can't clip it. A tile's icon and name are the two halves of its `KIND_LABEL`, split at the first space.

### Bots

"Ask a bot…" in the flow builder opens `BotPicker`. A bot designs a session and hands it over **sealed**: an ordinary assignment (`SharedConfig`) with `hideConfig: true` and a `bot` tag (`BotTag`: who, which gender, the mood, what it said, the time asked for). So a bot's session runs through everything a share code does, and the loaded-assignment view shows it with the bot's banner in place of the plain one. Everything about the bots lives in `src/lib/bots.ts`:
- There are ten (`BOTS`): the Gambler, the Drill Sergeant, the Puzzler, the Tease, the Monk, the Warden, the Softie, the Gremlin, the Punisher and the Jester. The Gremlin has no favourites at all (an empty `taste`). The picker shows them as a grid of cards, five to a row on a desktop (two rows, which fit an 800-pixel-tall window without scrolling) and one to a row on a phone: check both when a bot is added.
- A mood's `id` is stored and never shown, and a test checks that no mood id of any bot turns up as a word in the picker. So pick an id that no line or blurb uses (the Tease's lighter mood is `coy`, because the Jester's blurb says "playful") A bot is a **taste** (how much it favours the tasks it likes best, and how much every other task: `other`), a **temper** (`harsh`, `secret`, `range`: how strict the settings are, how much is hidden, how wide the ranges are) and an **attitude to time** (`lean`, `spread`)
- **The time asked for is a suggestion.** `botTarget` picks what the bot aims for inside its band (`timeBand`), and the session is then filled to that. The user is never told the target, nor how a bot treats the time: a bot's description in the picker (`blurb`) says what it likes to set and how, and nothing about time. The max session time is the user's own and sits outside the assignment, so no bot can touch it: it is the one guarantee a sealed session has, which is why the picker shows its controls and warns while it is off
- **A taste is a preference, never a limit.** `botTaste` gives every task in `BOT_KINDS` a weight for a bot in a mood, and none is ever zero: any bot may set any task, only less often the ones it has no taste for. Don't bring back a list of tasks a bot is held to
- **A mood** (`BotMood`, three per bot) is laid over all of that for one session: it scales the time, shifts the temper, multiplies the taste (`taste` for the tasks it names, `other` for the rest), and can swap the shapes. **A mood is never named to the user.** What the bot says (`moodLine`) is the only hint, and a bot that `bluffs` (the Tease) may say a line of any of its moods
- **A mood is settled before a session is asked for, and held** (`botPrefs.ts`): `openBotPrefs()` draws a mood for every bot that has none when the picker opens, and it lasts until that bot's session is locked (`releaseMood`, called from `App`) or for `MOOD_HOLD_MS`. Don't draw it at the moment of asking: sending a session back would then be a way to fish for a kinder one. The preferences are stored in the share-code encoding, so a mood can't be read off localStorage
- The gender picker (`BOT_GENDERS`: women, men, neither) changes the bots' names and nothing else. What a bot says is in the first person, so no line needs a pronoun: keep it that way
- **A session is built by filling time** (`botSession`). A shape is drawn (one task, a ladder, a mix, pools, a loop), and each task is sized to its share of what is left (`fill`), so one that came out long or short is made up for by the next. A task is sized through its `Sizer`: one open setting (pieces, wins, seconds), searched until `expectedMs` is nearest the time wanted. A session that still comes out short is topped up with more tasks
- The time a bot counts a task as comes from `estimateTask()`, so a bot needs nothing new when an estimate changes. **A new task kind needs a case in `sizer()` and a place in `BOT_KINDS`**; every bot then sets it now and then, and it goes in a bot's taste if that bot should favour it
- Hold still is never set (it is not in `BOT_KINDS`): it needs a camera, and a sealed session can't ask for one before it starts
- Everything is a function of the generator passed in, so a test replays a session from a seed. `bots.test.ts` runs every bot in every mood over many seeds and lengths, and checks that each session survives `normalizeFlow()`, can be expanded, and lands within 30% of the time the bot aimed for
- **A bot's session borrows the builder.** `useFlowDesign` sets the user's own design aside when one is loaded (`own`, saved with the current design) and puts it back when the session is sent back or locked. It brings no image pools, so it plays on the ones the user has switched on. A tag that names no bot there is (`readBotTag`) is dropped, and the session is then a plain assignment

### Task editor

`TaskEditor` shows the same three things for every task, round the task's own fields:
- **The description** (`KIND_DESC`), under the title: one brief line on how the task is played, and nothing else. What a setting does belongs in that setting's label (the slot machine's pay table is long, so it sits in a section that opens); how progress is saved, what a reload does and how the task works inside don't belong in the editor at all
- **The time estimate**, under the fields and above the buttons, so it stays in view while the fields scroll. `TaskEditor` renders it itself from `estimateTask(draft)` in `src/lib/estimate.ts`, so a task's fields never word an estimate of their own. It is left out while the draft can't be saved
- An estimate is `exact` (a wait: the time it is set to), `least` (hold, hold still, tap, sequence: a flawless run, which a slip adds to) or `about` (everything else: a typical run). `minMs` and `maxMs` are the ends of the settings' ranges, and `estimateText()` words them the same way for every task
- A task of chance (slot machine, wheel, blackjack, scratch card, minesweeper, pig) keeps the maths of its estimate in its own module (`slotsEstimate`, `estimateWheel` and so on) and adds a `detail`: the plays to expect and the odds. The other tasks go by rules of thumb, which are constants at the top of `estimate.ts`
- A new task kind needs a case in `estimateTask()` and a line in `KIND_DESC`. Drafts arrive through share codes, so an estimate must stay finite whatever a draft holds

### Shared images

Images in `src/img/<pool>/` are bundled at build time and registered in `puzzleImages.ts`. They are used as the source material for jigsaw, sliding, memory, sequence, slot machine, blackjack, scratch card, minesweeper, rotate the tiles, lights out, pig, fog maze, and slideshow tasks.

`src/img/` is **gitignored** — the real images live in a separate private repo (`subswitchmachine/lockmeup-images`) that the deploy workflow checks out into `src/img` using the `IMAGES_DEPLOY_KEY` secret. Locally, clone that repo into `src/img` to work with the real set. When `src/img` is empty the registry falls back to the placeholder pool in `src/img-sample/`, which exists so a bare checkout (and the tests) still run. Stored `imageId`s are `<pool>/<filename>`, so never rename files or pools in the images repo — live locks resolve against them.

## Conventions

- All CSS is in `src/App.css` and `src/index.css` (global tokens). No CSS modules, no Tailwind.
- CSS custom properties for theming: `--text`, `--text-h`, `--bg`, `--panel`, `--border`, `--accent`, `--accent-bg`, `--accent-border`, `--pass`, `--fail`, `--shadow`.
- Task editor rows use the `Row` component (label + controls grid). Section dividers use `ModalSection`.
- `flow-random` is a pill-style toggle label that hides its checkbox visually — the whole label is the click target, `:has(:checked)` drives the active style.
- Tests are Vitest + Testing Library, colocated as `*.test.ts(x)` next to the code they cover; component tests opt into the DOM with `// @vitest-environment happy-dom`. CI runs lint, tests and build.
- `newFlowId()` uses a module-level counter for stable React keys. The counter starts again on every page load, so an id is unique only within one load: a flow read from storage must go through `normalizeFlow()`, which gives every item a fresh id. Without that, a task added after a reload can share an id with a restored one, and removing either removes both.
