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
| `src/lib/trustedTime.ts` | External time fetch to resist clock manipulation |
| `src/lib/patchNotes.ts` | Patch notes entries and the seen flag (localStorage) |
| `src/lib/puzzleImages.ts` | Registry of bundled images used by puzzle tasks |
| `src/lib/slots.ts` | Slot machine odds, spin results and wheel geometry |
| `src/lib/wheel.ts` | Wheel of fortune: building a wheel, drawing spins, totals, geometry, the editor's estimate |
| `src/lib/blackjack.ts` | Blackjack: cards, hand values, playing a hand out of a shoe, what a hand is worth, the editor's estimate |
| `src/components/TaskEditor.tsx` | Modal editor for a single `TaskDraft` |
| `src/components/FlowBuilder.tsx` | Full flow design UI: task list, pools, loops, share/import |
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
across a reload (the wait, the wheel, blackjack) reports its own elapsed time to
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

`SlotsTask` is pure luck, and the maths lives in `src/lib/slots.ts`:
- Face 0 on every wheel is the jackpot (a drawn key); the other faces are pool images. A jackpot is 1 in faces³, so `draftToSpec` clamps the face count (2–20) because drafts can arrive through share codes
- A spin's result is drawn when the spin starts; the animation only shows it. Timers bank the result, so a hidden tab (where `requestAnimationFrame` stops) still settles
- The wheels follow the canvas-task pattern: animation state in refs, strip transforms written straight to the DOM each frame
- Jackpots won and spins taken are saved through `taskProgressStore` after every spin, so a reload keeps them. Spins go in the session log through the optional `TaskResult.spins`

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

The `AddMenu` dropdown uses `position: fixed` with coordinates from `getBoundingClientRect()` at open time — this is intentional to prevent clipping at the bottom of the viewport.

### Shared images

Images in `src/img/<pool>/` are bundled at build time and registered in `puzzleImages.ts`. They are used as the source material for jigsaw, sliding, memory, sequence, slot machine, blackjack, and slideshow tasks.

`src/img/` is **gitignored** — the real images live in a separate private repo (`subswitchmachine/lockmeup-images`) that the deploy workflow checks out into `src/img` using the `IMAGES_DEPLOY_KEY` secret. Locally, clone that repo into `src/img` to work with the real set. When `src/img` is empty the registry falls back to the placeholder pool in `src/img-sample/`, which exists so a bare checkout (and the tests) still run. Stored `imageId`s are `<pool>/<filename>`, so never rename files or pools in the images repo — live locks resolve against them.

## Conventions

- All CSS is in `src/App.css` and `src/index.css` (global tokens). No CSS modules, no Tailwind.
- CSS custom properties for theming: `--text`, `--text-h`, `--bg`, `--panel`, `--border`, `--accent`, `--accent-bg`, `--accent-border`, `--pass`, `--fail`, `--shadow`.
- Task editor rows use the `Row` component (label + controls grid). Section dividers use `ModalSection`.
- `flow-random` is a pill-style toggle label that hides its checkbox visually — the whole label is the click target, `:has(:checked)` drives the active style.
- Tests are Vitest + Testing Library, colocated as `*.test.ts(x)` next to the code they cover; component tests opt into the DOM with `// @vitest-environment happy-dom`. CI runs lint, tests and build.
- `newFlowId()` uses a module-level counter for stable React keys. The counter starts again on every page load, so an id is unique only within one load: a flow read from storage must go through `normalizeFlow()`, which gives every item a fresh id. Without that, a task added after a reload can share an id with a restored one, and removing either removes both.
