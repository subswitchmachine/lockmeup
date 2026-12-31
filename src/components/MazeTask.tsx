import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  MAZE_SWIPE_PX,
  buildMaze,
  canGo,
  exitLocked,
  mazeGrid,
  mazeSolved,
  readProgress,
  startProgress,
  stepTo,
  swipeDir,
  type Maze,
  type MazeDir,
  type MazeProgress,
} from '../lib/maze'
import { imageUrl } from '../lib/puzzleImages'
import { clearTaskProgress, loadTaskProgress, saveTaskProgress } from '../lib/taskProgressStore'

interface MazeTaskProps {
  imageId: string
  /** Cell count on the shorter side; the longer side is derived from the image. */
  size: number
  /** What the maze is built from. */
  seed: number
  /** Keys to pick up before the way out opens. */
  keys: number
  /** Whether the fog closes in again on what is out of sight. */
  forget: boolean
  /** Hide how many keys the maze holds. */
  hideTarget: boolean
  /** When set, the ground covered survives a page reload. */
  persistKey?: string
  nextLabel: string
  /**
   * `elapsedMs` is how long the task took on the device clock, reloads
   * included, or null when there was no saved start to measure from.
   */
  onComplete: (errors: number, elapsedMs: number | null) => void
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** The keys that move the player, by `KeyboardEvent.key`. */
const KEY_DIR: Record<string, MazeDir> = {
  ArrowUp: 'up',
  ArrowRight: 'right',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  w: 'up',
  d: 'right',
  s: 'down',
  a: 'left',
}

const PAD: { dir: MazeDir; label: string; glyph: string }[] = [
  { dir: 'left', label: 'Left', glyph: '←' },
  { dir: 'up', label: 'Up', glyph: '↑' },
  { dir: 'down', label: 'Down', glyph: '↓' },
  { dir: 'right', label: 'Right', glyph: '→' },
]

/** What the last step ran into, for the line above the board. */
type Note = 'key' | 'locked' | null

/** A finger on the maze: which pointer, and where its next step is measured from. */
interface Swipe {
  id: number
  x: number
  y: number
}

/** A maze and how far the player has got in it. */
interface Play {
  maze: Maze
  progress: MazeProgress
}

/**
 * Fog maze: a maze lies over the image, hidden in fog. The player sees only
 * the passages within a couple of steps, and the image shows wherever the fog
 * has lifted. The way out opens once every key has been picked up.
 *
 * The maze comes from the seed, so a reload brings back the same one. The
 * progress is saved after every step, so a reload carries on from the same
 * place. Nothing is drawn while the task runs, so the order of saving and
 * showing doesn't matter the way it does for the games of chance.
 */
export function MazeTask({
  imageId,
  size,
  seed,
  keys,
  forget,
  hideTarget,
  persistKey,
  nextLabel,
  onComplete,
}: MazeTaskProps) {
  const url = imageUrl(imageId)
  /** The maze and how far the player has got in it. Null until the image has loaded. */
  const [play, setPlay] = useState<Play | null>(null)
  const [note, setNote] = useState<Note>(null)

  /** The play as last set, for key presses and swipes. */
  const playRef = useRef<Play | null>(null)
  /** The swipe under way, if any. Only one pointer moves the player at a time. */
  const swipeRef = useRef<Swipe | null>(null)
  /**
   * When the task began, on the device clock: saved with the progress, so the
   * session log's duration covers the time before a reload. Display only.
   */
  const wallStartRef = useRef<number | null>(null)
  /** Saves go out one after another, so an older one can't land on a newer. */
  const savesRef = useRef<Promise<unknown>>(Promise.resolve())

  const save = ({ maze, progress }: Play) => {
    if (!persistKey) return
    const payload = {
      cols: maze.cols,
      rows: maze.rows,
      at: progress.at,
      seen: progress.seen.map((on) => (on ? 1 : 0)),
      found: progress.found,
      moves: progress.moves,
      wallStart: wallStartRef.current,
    }
    savesRef.current = savesRef.current
      .then(() => saveTaskProgress(persistKey, payload))
      .catch(() => undefined)
  }

  // Derive a grid of square cells from the image's shape once it has loaded,
  // build the maze for it, then bring back the progress from before a reload
  // or start at the beginning.
  useEffect(() => {
    let cancelled = false
    const img = new Image()
    img.src = url
    img.onload = async () => {
      const { cols, rows } = mazeGrid(size, img.naturalWidth / img.naturalHeight)
      const maze = buildMaze(cols, rows, seed, keys)
      let restored: MazeProgress | null = null
      if (persistKey) {
        const saved = (await loadTaskProgress(persistKey).catch(() => null)) as Record<
          string,
          unknown
        > | null
        if (cancelled) return
        wallStartRef.current = finite(saved?.wallStart) ? saved.wallStart : Date.now()
        // Progress saved for another grid (the image has changed shape) can't be used.
        restored = readProgress(maze, saved, forget)
      }
      if (cancelled) return
      const first: Play = { maze, progress: restored ?? startProgress(maze) }
      if (!restored) save(first)
      playRef.current = first
      setPlay(first)
    }
    return () => {
      cancelled = true
    }
    // `save` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, size, seed, keys, forget, persistKey])

  /** One step that way. False when a wall, or the end of the maze, stopped it. */
  const step = (dir: MazeDir): boolean => {
    const now = playRef.current
    if (!now) return false
    const { maze, progress } = now
    const next = stepTo(maze, progress, dir, forget)
    if (next === progress) return false
    const after: Play = { maze, progress: next }
    playRef.current = after
    setPlay(after)
    setNote(
      next.found.length > progress.found.length
        ? 'key'
        : next.at === maze.exit && exitLocked(maze, next)
          ? 'locked'
          : null,
    )
    save(after)
    return true
  }

  // A swipe over the maze: a step for every `MAZE_SWIPE_PX` the finger
  // travels, so a flick is one step and a longer drag walks on, round corners
  // too. Where the finger comes down doesn't matter, only which way it goes.
  const onSwipeStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeRef.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    try {
      // Keep the swipe when the finger strays off the maze.
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // No capture to be had: the swipe just ends at the maze's edge.
    }
    swipeRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }

  const onSwipeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current
    if (!swipe || swipe.id !== e.pointerId) return
    for (;;) {
      const dir = swipeDir(e.clientX - swipe.x, e.clientY - swipe.y)
      if (!dir) return
      // The distance is spent whether or not a wall stopped the step. The
      // drift to the side is dropped with it, so a swipe that isn't quite
      // straight doesn't turn a corner by itself.
      if (dir === 'left' || dir === 'right') {
        swipe.x += dir === 'right' ? MAZE_SWIPE_PX : -MAZE_SWIPE_PX
        swipe.y = e.clientY
      } else {
        swipe.y += dir === 'down' ? MAZE_SWIPE_PX : -MAZE_SWIPE_PX
        swipe.x = e.clientX
      }
      step(dir)
    }
  }

  const onSwipeEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (swipeRef.current?.id === e.pointerId) swipeRef.current = null
  }

  // The arrow keys, and W A S D, each take a step.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const dir = KEY_DIR[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!dir) return
      e.preventDefault() // the arrows would scroll the page
      step(dir)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // `step` reads the rest from refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forget, persistKey])

  if (!play) return <p className="jigsaw-loading">Loading maze…</p>
  const { maze, progress } = play

  if (mazeSolved(maze, progress)) {
    const finish = () => {
      if (persistKey) void clearTaskProgress(persistKey).catch(() => undefined)
      const began = wallStartRef.current
      onComplete(0, began === null ? null : Math.max(0, Date.now() - began))
    }
    // Reveal the full (undistorted) image, like the sliding puzzle's finished view.
    return (
      <div className="sliding-solved">
        <span className="jigsaw-solved-msg">You are out!</span>
        <img className="sliding-finished" src={url} alt="Completed image" />
        <button type="button" className="primary" onClick={finish}>
          {nextLabel}
        </button>
      </div>
    )
  }

  const { cols, rows } = maze
  const { at, seen, found } = progress
  const locked = exitLocked(maze, progress)
  const keysLeft = maze.keys.length - found.length
  const hasKeys = maze.keys.length > 0

  let status = hasKeys || hideTarget ? 'Find the keys, then the way out' : 'Find the way out'
  let tone = ''
  if (note === 'key') {
    status = !locked ? 'Key found! The way out is open' : 'Key found!'
    tone = 'win'
  } else if (note === 'locked') {
    status = hideTarget
      ? 'The way out is locked. There are keys still to find'
      : `The way out is locked. ${keysLeft} ${keysLeft === 1 ? 'key' : 'keys'} to find`
    tone = 'loss'
  }

  /** The walls of the cells the fog is off, as one path: a unit a cell. */
  let walls = ''
  for (let cell = 0; cell < seen.length; cell++) {
    if (!seen[cell]) continue
    const x = cell % cols
    const y = Math.floor(cell / cols)
    if (!canGo(maze, cell, 'up')) walls += `M${x} ${y}h1`
    if (!canGo(maze, cell, 'right')) walls += `M${x + 1} ${y}v1`
    if (!canGo(maze, cell, 'down')) walls += `M${x} ${y + 1}h1`
    if (!canGo(maze, cell, 'left')) walls += `M${x} ${y}v1`
  }

  /** What a cell holds and how it reads aloud. Fog says nothing of what is under it. */
  const cellOf = (cell: number) => {
    const where = `Row ${Math.floor(cell / cols) + 1}, column ${(cell % cols) + 1}`
    if (!seen[cell]) return { cls: '', label: `${where}: fog`, body: null }
    if (cell === at) return { cls: 'seen', label: `${where}: you are here`, body: null }
    if (cell === maze.exit) {
      return {
        cls: `seen exit${locked ? ' locked' : ''}`,
        label: `${where}: the way out, ${locked ? 'locked' : 'open'}`,
        body: <ExitIcon locked={locked} />,
      }
    }
    if (maze.keys.includes(cell) && !found.includes(cell)) {
      return { cls: 'seen key', label: `${where}: a key`, body: <KeyIcon /> }
    }
    return { cls: 'seen', label: `${where}: clear`, body: null }
  }

  return (
    <div className="maze">
      <div className="maze-body" style={{ '--cols': cols, '--rows': rows } as CSSProperties}>
        <div className="maze-header">
          <span className={`maze-status ${tone}`.trim()} role="status">
            {status}
          </span>
          <span className="maze-score">
            {(hasKeys || hideTarget) && (
              <span className="maze-count">
                Keys {found.length}
                {!hideTarget && ` / ${maze.keys.length}`}
              </span>
            )}
            <span>
              {progress.moves.toLocaleString()} {progress.moves === 1 ? 'step' : 'steps'}
            </span>
          </span>
        </div>
        <div
          className="maze-board"
          onPointerDown={onSwipeStart}
          onPointerMove={onSwipeMove}
          onPointerUp={onSwipeEnd}
          onPointerCancel={onSwipeEnd}
        >
          <img src={url} alt="" draggable={false} />
          <div className="maze-grid">
            {seen.map((_, cell) => {
              const c = cellOf(cell)
              return (
                <div
                  key={cell}
                  className={`maze-cell ${c.cls}`.trim()}
                  role="img"
                  aria-label={c.label}
                >
                  {c.body}
                </div>
              )
            })}
          </div>
          <svg
            className="maze-walls"
            viewBox={`0 0 ${cols} ${rows}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {/* A light line under a dark one, so the walls read on any image. */}
            <path className="maze-wall-edge" d={walls} />
            <path className="maze-wall" d={walls} />
          </svg>
          <span
            className="maze-player"
            aria-hidden="true"
            style={{
              transform: `translate(${(at % cols) * 100}%, ${Math.floor(at / cols) * 100}%)`,
            }}
          />
        </div>
        <div className="maze-pad" role="group" aria-label="Move">
          {PAD.map((b) => (
            <button key={b.dir} type="button" aria-label={b.label} onClick={() => step(b.dir)}>
              {b.glyph}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** A key. Drawn, so it never depends on the fonts a device has. */
function KeyIcon() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <g
        transform="rotate(-45 32 32)"
        fill="none"
        stroke="currentColor"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="18" cy="32" r="10" />
        <path d="M28 32H58M48 32v10M57 32v8" />
      </g>
    </svg>
  )
}

/** The way out: a doorway, with a bar across it while it is locked. */
function ExitIcon({ locked }: { locked: boolean }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M16 56V26a16 16 0 0 1 32 0v30z"
        fill={locked ? 'none' : 'currentColor'}
        fillOpacity="0.35"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      {locked && (
        <path d="M10 38h44" fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
      )}
    </svg>
  )
}
