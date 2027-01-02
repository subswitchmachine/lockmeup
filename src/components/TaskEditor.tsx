import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  PIECE_OPTIONS,
  type FocusSensitivity,
  type HoldSize,
  type HoldSpeed,
  type MismatchSpeed,
  type Punishment,
  type SequenceFlashSpeed,
  type SequencePunishment,
  type SlideInterval,
  type SlideshowDraft,
  type SteadyDifficulty,
  type SteadyPunishment,
  type TapWindow,
  type TaskDraft,
} from '../lib/tasks'
import type { DurationUnit } from '../lib/time'
import {
  NumberInput,
  OptionSelect,
  RandomToggle,
  RangeInputs,
  UnitSelect,
} from './flowControls'
import { SlotPays } from './SlotPays'
import { estimateTask, estimateText } from '../lib/estimate'
import { flushPendingEdits } from '../lib/flowUtils'
import {
  BJ_DECK_OPTIONS,
  BJ_MAX_WINS,
  clampDecks,
  lossMode,
} from '../lib/blackjack'
import {
  SCRATCH_COINS,
  SCRATCH_COIN_LABEL,
  SCRATCH_MARK_OPTIONS,
  SCRATCH_MAX_WINS,
  SCRATCH_ONE_IN_OPTIONS,
  SCRATCH_SPEEDS,
  SCRATCH_SPEED_LABEL,
  clampMarks,
  clampOneIn,
  scratchCoin,
  scratchSpeed,
} from '../lib/scratch'
import {
  LIGHTS_MAX_PRESSES,
  LIGHTS_SIZE_OPTIONS,
  clampLightsSize,
  clampPresses,
} from '../lib/lights'
import {
  MINES_DENSITIES,
  MINES_DENSITY_LABEL,
  MINES_LIFE_OPTIONS,
  MINES_MAX_BOARDS,
  MINES_SIZES,
  MINES_SIZE_LABEL,
  clampLives,
  minesDensity,
  minesLayout,
  minesSize,
} from '../lib/mines'
import { MAZE_KEY_OPTIONS, MAZE_SIZE_OPTIONS, clampKeys, clampMazeSize } from '../lib/maze'
import {
  PIG_DIFFICULTIES,
  PIG_DIFFICULTY_LABEL,
  PIG_MAX_ROUNDS,
  PIG_TURN_OPTIONS,
  clampTurns,
  pigDifficulty,
  pigTarget,
} from '../lib/pig'
import { ROTATE_SIZE_OPTIONS, clampRotateSize } from '../lib/rotate'
import {
  SLOT_GLYPH,
  SLOT_MAX_FACES,
  SLOT_MAX_GOAL,
  SLOT_MAX_SYMBOL_FACES,
  SLOT_PRESETS,
  SLOT_PRESET_LABEL,
  SLOT_SYMBOLS,
  SLOT_SYMBOL_NAME,
  clampFaces,
  facesTotal,
  matchPreset,
  presetFaces,
  presetTakesAll,
  slotRules,
  slotsProblem,
} from '../lib/slots'
import {
  WHEEL_MAX_SEGMENTS,
  WHEEL_MAX_SPINS,
  WHEEL_MULTIPLIERS,
  WHEEL_PRESETS,
  buildWheel,
  clampMultiplier,
  multiplierLabel,
  newWheelRow,
  wedgeCount,
  wheelProblem,
  type WheelPreset,
  type WheelSegmentDraft,
} from '../lib/wheel'
import { WheelFace } from './WheelFace'

const KIND_TITLE: Record<TaskDraft['kind'], string> = {
  jigsaw: 'Puzzle',
  sliding: 'Sliding',
  memory: 'Memory',
  typing: 'Typing',
  wait: 'Wait',
  hold: 'Hold',
  focus: 'Hold still',
  tap: 'Tap',
  sequence: 'Sequence',
  steady: 'Steady hand',
  slots: 'Slot machine',
  wheel: 'Wheel of fortune',
  blackjack: 'Blackjack',
  scratch: 'Scratch card',
  mines: 'Minesweeper',
  rotate: 'Rotate the tiles',
  lights: 'Lights out',
  pig: 'Pig',
  maze: 'Fog maze',
}

/** How each task is played, in a line. The settings below speak for themselves. */
const KIND_DESC: Record<TaskDraft['kind'], string> = {
  jigsaw: 'Put the pieces of a scrambled photo back together.',
  sliding: 'Slide the tiles on a grid to restore the photo.',
  memory: 'Flip tiles two at a time to find every matching pair.',
  typing: 'Type a line a set number of times.',
  wait: 'Wait out a timer.',
  hold: 'Press and hold a drifting circle, keeping the pointer on it.',
  focus: 'Stay still while the webcam watches for movement.',
  tap: 'Tap a button each time it appears, before its window closes.',
  sequence: 'Watch tiles light up in order, then tap them back in the same order.',
  steady: 'Trace a path from start to end without touching the walls.',
  slots: 'Spin three wheels and line up symbols for points, until you reach the goal. Pure luck.',
  wheel: 'Spin a wheel, then wait out the time it gives you.',
  blackjack: 'Win hands of blackjack against the dealer. Hit, stand or double: a double counts twice.',
  scratch: 'Scratch tickets to find their marks. All keys wins a ticket; a cross loses it.',
  mines: 'Open every square that hides no mine. A number counts the mines around its square.',
  rotate: 'Tap the tiles of a cut-up photo to turn them until every one is upright.',
  lights: 'Put out every light. Pressing one switches it and the lights next to it.',
  pig: 'Roll a die to build a pot, and bank it before a 1 empties it. Reach the target before the turns run out.',
  maze: 'Find the way out of a maze hidden in fog. Any keys must be picked up first.',
}

interface TaskEditorProps {
  /** Initial draft to edit (a copy is held locally and committed on Save). */
  initial: TaskDraft
  title?: string
  onSave: (draft: TaskDraft) => void
  onCancel: () => void
}

/**
 * Modal editor for a single task draft. Edits are buffered locally; the parent
 * is only notified on Save. Esc and backdrop click cancel.
 */
export function TaskEditor({ initial, title, onSave, onCancel }: TaskEditorProps) {
  const [draft, setDraft] = useState<TaskDraft>(initial)
  // Mirrors the latest committed draft so save can read it after a blur-driven
  // flush, even though the click handler's closure captured an older value.
  // useLayoutEffect (not useEffect) because flushSync flushes layout effects
  // synchronously but defers passive effects to after it returns.
  const draftRef = useRef(draft)
  useLayoutEffect(() => {
    draftRef.current = draft
  }, [draft])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  // Save needs to commit any in-flight number-input edits first (blurring runs
  // NumberInput's finalise: clamp + min ≤ max coupling), then read draftRef
  // rather than the closure to pick up the freshly flushed state.
  const handleSave = () => {
    flushPendingEdits()
    onSave(draftRef.current)
  }

  const valid = isValid(draft)
  // Kept between renders: the wheel's estimate plays the wheel a few thousand times.
  const estimate = useMemo(() => (valid ? estimateTask(draft) : null), [draft, valid])

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{title ?? KIND_TITLE[draft.kind]}</h2>
        {!title && <p className="modal-desc">{KIND_DESC[draft.kind]}</p>}
        <div className="modal-body">
          <Fields draft={draft} onChange={setDraft} />
        </div>
        {estimate && (
          <p className="modal-estimate">
            <span className="modal-estimate-label">Estimated time</span>
            <strong className="modal-estimate-time">{estimateText(estimate)}</strong>
            {estimate.detail && <span className="modal-estimate-detail">{estimate.detail}</span>}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={!valid} onClick={handleSave}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

function isValid(draft: TaskDraft): boolean {
  if (draft.kind === 'typing') return draft.line.trim().length > 0
  if (draft.kind === 'wheel') return wheelProblem(draft.segments) === null
  if (draft.kind === 'slots') {
    return (
      slotsProblem(
        clampFaces(draft.faces),
        draft.sticky !== false,
        draft.takeAll === true,
        Math.max(draft.minGoal, draft.maxGoal),
      ) === null
    )
  }
  return true
}

function Fields({
  draft,
  onChange,
}: {
  draft: TaskDraft
  onChange: (d: TaskDraft) => void
}) {
  switch (draft.kind) {
    case 'jigsaw':
      return (
        <>
          <CountField
            label="Pieces"
            options={PIECE_OPTIONS}
            random={draft.random}
            min={draft.minPieces}
            max={draft.maxPieces}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxPieces: r ? draft.maxPieces : draft.minPieces })
            }
            setSingle={(v) => onChange({ ...draft, minPieces: v, maxPieces: v })}
            setMin={(v) =>
              onChange({ ...draft, minPieces: v, maxPieces: Math.max(v, draft.maxPieces) })
            }
            setMax={(v) =>
              onChange({ ...draft, minPieces: Math.min(v, draft.minPieces), maxPieces: v })
            }
          />
          <Row label="Rotate pieces">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.rotate}
                onChange={(e) => onChange({ ...draft, rotate: e.target.checked })}
              />
              Pieces start turned; tap to rotate
            </label>
          </Row>
        </>
      )
    case 'sliding':
      return (
        <>
          <CountField
            label="Tiles per short side"
            random={draft.random}
            min={draft.minSize}
            max={draft.maxSize}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxSize: r ? draft.maxSize : draft.minSize })
            }
            setSingle={(v) => onChange({ ...draft, minSize: v, maxSize: v })}
            setMin={(v) => onChange({ ...draft, minSize: v, maxSize: Math.max(v, draft.maxSize) })}
            setMax={(v) => onChange({ ...draft, minSize: Math.min(v, draft.minSize), maxSize: v })}
          />
          <Row label="Solid-tile assist">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.assist ?? true}
                onChange={(e) => onChange({ ...draft, assist: e.target.checked })}
              />
              Number hard-to-place tiles
            </label>
          </Row>
        </>
      )
    case 'memory':
      return (
        <>
          <CountField
            label="Pairs"
            random={draft.random}
            min={draft.minPairs}
            max={draft.maxPairs}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxPairs: r ? draft.maxPairs : draft.minPairs })
            }
            setSingle={(v) => onChange({ ...draft, minPairs: v, maxPairs: v })}
            setMin={(v) =>
              onChange({ ...draft, minPairs: v, maxPairs: Math.max(v, draft.maxPairs) })
            }
            setMax={(v) =>
              onChange({ ...draft, minPairs: Math.min(v, draft.minPairs), maxPairs: v })
            }
          />
          <Row label="Mismatch flip-back">
            <select
              value={draft.mismatchSpeed}
              onChange={(e) =>
                onChange({ ...draft, mismatchSpeed: e.target.value as MismatchSpeed })
              }
            >
              <option value="quick">Quick (0.5s)</option>
              <option value="normal">Normal (0.8s)</option>
              <option value="slow">Slow (1.5s)</option>
              <option value="verySlow">Very slow (3s)</option>
            </select>
          </Row>
          <Row label="Wait between guesses">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.guessDelay}
                onChange={(e) => onChange({ ...draft, guessDelay: e.target.checked })}
              />
              Force a pause
            </label>
            {draft.guessDelay && (
              <>
                <NumberInput
                  value={draft.guessDelayAmount}
                  min={1}
                  onChange={(v) => onChange({ ...draft, guessDelayAmount: v })}
                />
                <UnitSelect
                  value={draft.guessDelayUnit}
                  onChange={(u) => onChange({ ...draft, guessDelayUnit: u })}
                />
              </>
            )}
          </Row>
        </>
      )
    case 'typing':
      return (
        <>
          <Row label="Line to type">
            <textarea
              className="typing-task-line-input"
              value={draft.line}
              spellCheck={false}
              onChange={(e) => onChange({ ...draft, line: e.target.value })}
              placeholder="Enter the text to type…"
            />
          </Row>
          {draft.line.trim().length === 0 && (
            <p className="modal-validation">Enter the line to type before saving.</p>
          )}
          <CountField
            label="Repetitions"
            random={draft.random}
            min={draft.minReps}
            max={draft.maxReps}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxReps: r ? draft.maxReps : draft.minReps })
            }
            setSingle={(v) => onChange({ ...draft, minReps: v, maxReps: v })}
            setMin={(v) => onChange({ ...draft, minReps: v, maxReps: Math.max(v, draft.maxReps) })}
            setMax={(v) => onChange({ ...draft, minReps: Math.min(v, draft.minReps), maxReps: v })}
          />
          <ModalSection label="On mistake" />
          <Row label="Penalty reps">
            {draft.penaltyRandom ? (
              <RangeInputs
                min={draft.minPenaltyReps}
                max={draft.maxPenaltyReps}
                onChange={(min, max) => onChange({ ...draft, minPenaltyReps: min, maxPenaltyReps: max })}
              />
            ) : (
              <NumberInput
                value={draft.minPenaltyReps}
                min={0}
                onChange={(v) => onChange({ ...draft, minPenaltyReps: v, maxPenaltyReps: v })}
              />
            )}
            <RandomToggle
              checked={draft.penaltyRandom}
              onChange={(r) => onChange({ ...draft, penaltyRandom: r, maxPenaltyReps: r ? draft.maxPenaltyReps : draft.minPenaltyReps })}
            />
          </Row>
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'wait':
      return (
        <>
          <DurationField
            label="Duration"
            random={draft.random}
            minAmount={draft.minAmount}
            maxAmount={draft.maxAmount}
            unit={draft.unit}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxAmount: r ? draft.maxAmount : draft.minAmount })
            }
            setSingle={(v) => onChange({ ...draft, minAmount: v, maxAmount: v })}
            setRange={(min, max) => onChange({ ...draft, minAmount: min, maxAmount: max })}
            setUnit={(u) => onChange({ ...draft, unit: u })}
          />
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'hold':
      return (
        <>
          <DurationField
            label="Duration"
            random={draft.random}
            minAmount={draft.minAmount}
            maxAmount={draft.maxAmount}
            unit={draft.unit}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxAmount: r ? draft.maxAmount : draft.minAmount })
            }
            setSingle={(v) => onChange({ ...draft, minAmount: v, maxAmount: v })}
            setRange={(min, max) => onChange({ ...draft, minAmount: min, maxAmount: max })}
            setUnit={(u) => onChange({ ...draft, unit: u })}
          />
          <Row label="Circle speed">
            <select
              value={draft.speed}
              onChange={(e) => onChange({ ...draft, speed: e.target.value as HoldSpeed })}
            >
              <option value="slow">Slow</option>
              <option value="medium">Medium</option>
              <option value="fast">Fast</option>
            </select>
          </Row>
          <Row label="Circle size">
            <select
              value={draft.size}
              onChange={(e) => onChange({ ...draft, size: e.target.value as HoldSize })}
            >
              <option value="small">Small</option>
              <option value="medium">Medium</option>
              <option value="large">Large</option>
            </select>
          </Row>
          <ModalSection label="On failure" />
          <PunishmentField
            value={draft.punishment}
            onChange={(p) => onChange({ ...draft, punishment: p })}
          />
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'focus':
      return (
        <>
          <DurationField
            label="Duration"
            random={draft.random}
            minAmount={draft.minAmount}
            maxAmount={draft.maxAmount}
            unit={draft.unit}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxAmount: r ? draft.maxAmount : draft.minAmount })
            }
            setSingle={(v) => onChange({ ...draft, minAmount: v, maxAmount: v })}
            setRange={(min, max) => onChange({ ...draft, minAmount: min, maxAmount: max })}
            setUnit={(u) => onChange({ ...draft, unit: u })}
          />
          <Row label="Motion sensitivity">
            <select
              value={draft.sensitivity}
              onChange={(e) =>
                onChange({ ...draft, sensitivity: e.target.value as FocusSensitivity })
              }
            >
              <option value="strict">Strict — tiniest movement punishes</option>
              <option value="normal">Normal</option>
              <option value="relaxed">Relaxed — tolerates fidgeting</option>
            </select>
          </Row>
          <Row label="Require">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.requireFace}
                onChange={(e) => onChange({ ...draft, requireFace: e.target.checked })}
              />
              face in frame
            </label>
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.requireTabFocus}
                onChange={(e) => onChange({ ...draft, requireTabFocus: e.target.checked })}
              />
              tab focus
            </label>
          </Row>
          <Row label="Camera">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.showCamera}
                onChange={(e) => onChange({ ...draft, showCamera: e.target.checked })}
              />
              show camera preview
            </label>
          </Row>
          <ModalSection label="On failure" />
          <PunishmentField
            value={draft.punishment}
            onChange={(p) => onChange({ ...draft, punishment: p })}
          />
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'tap':
      return (
        <>
          <DurationField
            label="Duration"
            random={draft.random}
            minAmount={draft.minAmount}
            maxAmount={draft.maxAmount}
            unit={draft.unit}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxAmount: r ? draft.maxAmount : draft.minAmount })
            }
            setSingle={(v) => onChange({ ...draft, minAmount: v, maxAmount: v })}
            setRange={(min, max) => onChange({ ...draft, minAmount: min, maxAmount: max })}
            setUnit={(u) => onChange({ ...draft, unit: u })}
          />
          <Row label="Button frequency">
            {draft.intervalRandom ? (
              <RangeInputs
                min={draft.intervalAmount}
                max={draft.intervalMaxAmount}
                onChange={(min, max) => onChange({ ...draft, intervalAmount: min, intervalMaxAmount: max })}
              />
            ) : (
              <NumberInput
                value={draft.intervalAmount}
                min={1}
                onChange={(v) => onChange({ ...draft, intervalAmount: v })}
              />
            )}
            <UnitSelect
              value={draft.intervalUnit}
              onChange={(u) => onChange({ ...draft, intervalUnit: u })}
            />
            <RandomToggle
              checked={draft.intervalRandom}
              onChange={(r) => onChange({ ...draft, intervalRandom: r, intervalMaxAmount: r ? draft.intervalMaxAmount : draft.intervalAmount })}
            />
          </Row>
          <Row label="Tap window">
            <select
              value={draft.window}
              onChange={(e) => onChange({ ...draft, window: e.target.value as TapWindow })}
            >
              <option value="quick">Quick (0.8s)</option>
              <option value="normal">Normal (1.8s)</option>
              <option value="slow">Slow (3.5s)</option>
            </select>
          </Row>
          <ModalSection label="On failure" />
          <PunishmentField
            value={draft.punishment}
            onChange={(p) => onChange({ ...draft, punishment: p })}
          />
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'sequence':
      return (
        <>
          <Row label="Tile count">
            <select
              value={draft.imageCount}
              onChange={(e) => onChange({ ...draft, imageCount: Number(e.target.value) })}
            >
              <option value={4}>4 tiles (2×2)</option>
              <option value={6}>6 tiles (2×3)</option>
              <option value={9}>9 tiles (3×3)</option>
            </select>
          </Row>
          <Row label="Start length">
            {draft.startRandom ? (
              <RangeInputs
                min={draft.minStartLength}
                max={draft.maxStartLength}
                onChange={(min, max) =>
                  onChange({
                    ...draft,
                    minStartLength: min,
                    maxStartLength: max,
                    minTargetLength: Math.max(min, draft.minTargetLength),
                    maxTargetLength: Math.max(max, draft.maxTargetLength),
                  })
                }
              />
            ) : (
              <NumberInput
                value={draft.minStartLength}
                min={1}
                onChange={(v) =>
                  onChange({
                    ...draft,
                    minStartLength: v,
                    maxStartLength: v,
                    minTargetLength: Math.max(v, draft.minTargetLength),
                    maxTargetLength: Math.max(v, draft.maxTargetLength),
                  })
                }
              />
            )}
            <RandomToggle
              checked={draft.startRandom}
              onChange={(r) =>
                onChange({ ...draft, startRandom: r, maxStartLength: r ? draft.maxStartLength : draft.minStartLength })
              }
            />
          </Row>
          <Row label="Target length">
            {draft.targetRandom ? (
              <RangeInputs
                min={draft.minTargetLength}
                max={draft.maxTargetLength}
                onChange={(min, max) =>
                  onChange({ ...draft, minTargetLength: min, maxTargetLength: max })
                }
              />
            ) : (
              <NumberInput
                value={draft.minTargetLength}
                min={draft.minStartLength}
                onChange={(v) =>
                  onChange({ ...draft, minTargetLength: v, maxTargetLength: v })
                }
              />
            )}
            <RandomToggle
              checked={draft.targetRandom}
              onChange={(r) =>
                onChange({ ...draft, targetRandom: r, maxTargetLength: r ? draft.maxTargetLength : draft.minTargetLength })
              }
            />
          </Row>
          <Row label="Flash speed">
            <select
              value={draft.flashSpeed}
              onChange={(e) =>
                onChange({ ...draft, flashSpeed: e.target.value as SequenceFlashSpeed })
              }
            >
              <option value="slow">Slow (1s)</option>
              <option value="normal">Normal (0.6s)</option>
              <option value="fast">Fast (0.35s)</option>
            </select>
          </Row>
          <ModalSection label="On wrong tap" />
          <SequencePunishmentField
            value={draft.punishment}
            onChange={(p) => onChange({ ...draft, punishment: p })}
          />
        </>
      )
    case 'steady':
      return (
        <>
          <Row label="Difficulty">
            <select
              value={draft.random ? 'random' : draft.difficulty}
              onChange={(e) => {
                if (e.target.value === 'random') {
                  onChange({ ...draft, random: true })
                } else {
                  onChange({ ...draft, random: false, difficulty: e.target.value as SteadyDifficulty })
                }
              }}
            >
              <option value="easy">Easy — wide corridor</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard — narrow corridor</option>
              <option value="random">Random</option>
            </select>
          </Row>
          <ModalSection label="On wall contact" />
          <SteadyPunishmentField
            value={draft.punishment}
            onChange={(p) => onChange({ ...draft, punishment: p })}
          />
          <ModalSection label="Display" />
          <SlideshowField
            value={draft.slideshow}
            onChange={(s) => onChange({ ...draft, slideshow: s })}
          />
        </>
      )
    case 'slots':
      return <SlotsFields draft={draft} onChange={onChange} />
    case 'wheel':
      return <WheelFields draft={draft} onChange={onChange} />
    case 'blackjack': {
      // A draft from a share code may carry values the fields don't offer.
      const loss = lossMode(draft.onLoss)
      const limit = BJ_MAX_WINS[loss]
      return (
        <>
          <CountField
            label="Wins needed"
            limit={limit}
            random={draft.winsRandom}
            min={draft.minWins}
            max={draft.maxWins}
            setRandom={(r) =>
              onChange({ ...draft, winsRandom: r, maxWins: r ? draft.maxWins : draft.minWins })
            }
            setSingle={(v) => onChange({ ...draft, minWins: v, maxWins: v })}
            setMin={(v) => onChange({ ...draft, minWins: v, maxWins: Math.max(v, draft.maxWins) })}
            setMax={(v) => onChange({ ...draft, minWins: Math.min(v, draft.minWins), maxWins: v })}
          />
          <Row label="A lost hand">
            <select
              value={loss}
              onChange={(e) => {
                // The most wins that can be asked for depends on this.
                const onLoss = lossMode(e.target.value)
                const cap = (v: number) => Math.min(v, BJ_MAX_WINS[onLoss])
                onChange({
                  ...draft,
                  onLoss,
                  minWins: cap(draft.minWins),
                  maxWins: cap(draft.maxWins),
                })
              }}
            >
              <option value="none">Costs nothing</option>
              <option value="lose-win">Takes a win away</option>
            </select>
          </Row>
          <Row label="Decks in the shoe">
            <OptionSelect
              options={BJ_DECK_OPTIONS}
              value={clampDecks(draft.decks)}
              onChange={(v) => onChange({ ...draft, decks: v })}
            />
          </Row>
        </>
      )
    }
    case 'scratch': {
      // A draft from a share code may carry values the fields don't offer.
      const oneIn = clampOneIn(draft.oneIn)
      const odds = SCRATCH_ONE_IN_OPTIONS.includes(oneIn)
        ? SCRATCH_ONE_IN_OPTIONS
        : [...SCRATCH_ONE_IN_OPTIONS, oneIn].sort((a, b) => a - b)
      const marks = clampMarks(draft.marks)
      return (
        <>
          <CountField
            label="Winning tickets needed"
            limit={SCRATCH_MAX_WINS}
            random={draft.winsRandom}
            min={draft.minWins}
            max={draft.maxWins}
            setRandom={(r) =>
              onChange({ ...draft, winsRandom: r, maxWins: r ? draft.maxWins : draft.minWins })
            }
            setSingle={(v) => onChange({ ...draft, minWins: v, maxWins: v })}
            setMin={(v) => onChange({ ...draft, minWins: v, maxWins: Math.max(v, draft.maxWins) })}
            setMax={(v) => onChange({ ...draft, minWins: Math.min(v, draft.minWins), maxWins: v })}
          />
          <Row label="A ticket wins">
            <select
              value={oneIn}
              onChange={(e) => onChange({ ...draft, oneIn: clampOneIn(Number(e.target.value)) })}
            >
              {odds.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? 'Every time' : `1 time in ${n}`}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Marks on a ticket">
            <OptionSelect
              options={SCRATCH_MARK_OPTIONS}
              value={marks}
              onChange={(v) => onChange({ ...draft, marks: v })}
            />
          </Row>
          <Row label="Coin size">
            <select
              value={scratchCoin(draft.coin)}
              onChange={(e) => onChange({ ...draft, coin: scratchCoin(e.target.value) })}
            >
              {SCRATCH_COINS.map((c) => (
                <option key={c} value={c}>
                  {SCRATCH_COIN_LABEL[c]}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Scratching speed">
            <select
              value={scratchSpeed(draft.speed)}
              onChange={(e) => onChange({ ...draft, speed: scratchSpeed(e.target.value) })}
            >
              {SCRATCH_SPEEDS.map((s) => (
                <option key={s} value={s}>
                  {SCRATCH_SPEED_LABEL[s]}
                </option>
              ))}
            </select>
          </Row>
        </>
      )
    }
    case 'mines': {
      // A draft from a share code may carry values the fields don't offer.
      const size = minesSize(draft.size)
      const density = minesDensity(draft.density)
      const lives = clampLives(draft.lives)
      return (
        <>
          <CountField
            label="Boards to clear"
            limit={MINES_MAX_BOARDS}
            random={draft.boardsRandom}
            min={draft.minBoards}
            max={draft.maxBoards}
            setRandom={(r) =>
              onChange({ ...draft, boardsRandom: r, maxBoards: r ? draft.maxBoards : draft.minBoards })
            }
            setSingle={(v) => onChange({ ...draft, minBoards: v, maxBoards: v })}
            setMin={(v) =>
              onChange({ ...draft, minBoards: v, maxBoards: Math.max(v, draft.maxBoards) })
            }
            setMax={(v) =>
              onChange({ ...draft, minBoards: Math.min(v, draft.minBoards), maxBoards: v })
            }
          />
          <Row label="Board size">
            <select
              value={size}
              onChange={(e) => onChange({ ...draft, size: minesSize(e.target.value) })}
            >
              {MINES_SIZES.map((s) => (
                <option key={s} value={s}>
                  {MINES_SIZE_LABEL[s]}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Mines">
            <select
              value={density}
              onChange={(e) => onChange({ ...draft, density: minesDensity(e.target.value) })}
            >
              {MINES_DENSITIES.map((d) => (
                <option key={d} value={d}>
                  {MINES_DENSITY_LABEL[d]} ({minesLayout(size, d).mines})
                </option>
              ))}
            </select>
          </Row>
          <Row label="Mines a board survives">
            <OptionSelect
              options={MINES_LIFE_OPTIONS}
              value={lives}
              onChange={(v) => onChange({ ...draft, lives: v })}
            />
          </Row>
        </>
      )
    }
    case 'rotate':
      return (
        <>
          <CountField
            label="Tiles per short side"
            options={ROTATE_SIZE_OPTIONS}
            random={draft.random}
            // A draft from a share code may carry a size the list doesn't offer.
            min={clampRotateSize(draft.minSize)}
            max={clampRotateSize(draft.maxSize)}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxSize: r ? draft.maxSize : draft.minSize })
            }
            setSingle={(v) => onChange({ ...draft, minSize: v, maxSize: v })}
            setMin={(v) => onChange({ ...draft, minSize: v, maxSize: Math.max(v, draft.maxSize) })}
            setMax={(v) => onChange({ ...draft, minSize: Math.min(v, draft.minSize), maxSize: v })}
          />
          <Row label="Plain-tile assist">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.assist}
                onChange={(e) => onChange({ ...draft, assist: e.target.checked })}
              />
              Mark the top of hard-to-read tiles
            </label>
          </Row>
        </>
      )
    case 'lights':
      return (
        <>
          <CountField
            label="Tiles per short side"
            options={LIGHTS_SIZE_OPTIONS}
            random={draft.random}
            // A draft from a share code may carry a size the list doesn't offer.
            min={clampLightsSize(draft.minSize)}
            max={clampLightsSize(draft.maxSize)}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxSize: r ? draft.maxSize : draft.minSize })
            }
            setSingle={(v) => onChange({ ...draft, minSize: v, maxSize: v })}
            setMin={(v) => onChange({ ...draft, minSize: v, maxSize: Math.max(v, draft.maxSize) })}
            setMax={(v) => onChange({ ...draft, minSize: Math.min(v, draft.minSize), maxSize: v })}
          />
          <CountField
            label="Presses to scramble"
            limit={LIGHTS_MAX_PRESSES}
            random={draft.pressesRandom}
            min={clampPresses(draft.minPresses)}
            max={clampPresses(draft.maxPresses)}
            setRandom={(r) =>
              onChange({
                ...draft,
                pressesRandom: r,
                maxPresses: r ? draft.maxPresses : draft.minPresses,
              })
            }
            setSingle={(v) => onChange({ ...draft, minPresses: v, maxPresses: v })}
            setMin={(v) =>
              onChange({ ...draft, minPresses: v, maxPresses: Math.max(v, draft.maxPresses) })
            }
            setMax={(v) =>
              onChange({ ...draft, minPresses: Math.min(v, draft.minPresses), maxPresses: v })
            }
          />
        </>
      )
    case 'pig': {
      // A draft from a share code may carry values the fields don't offer.
      const turns = clampTurns(draft.turns)
      const difficulty = pigDifficulty(draft.difficulty)
      return (
        <>
          <CountField
            label="Rounds to win"
            limit={PIG_MAX_ROUNDS}
            random={draft.roundsRandom}
            min={draft.minRounds}
            max={draft.maxRounds}
            setRandom={(r) =>
              onChange({ ...draft, roundsRandom: r, maxRounds: r ? draft.maxRounds : draft.minRounds })
            }
            setSingle={(v) => onChange({ ...draft, minRounds: v, maxRounds: v })}
            setMin={(v) =>
              onChange({ ...draft, minRounds: v, maxRounds: Math.max(v, draft.maxRounds) })
            }
            setMax={(v) =>
              onChange({ ...draft, minRounds: Math.min(v, draft.minRounds), maxRounds: v })
            }
          />
          <Row label="Turns in a round">
            <OptionSelect
              options={PIG_TURN_OPTIONS}
              value={turns}
              onChange={(v) => onChange({ ...draft, turns: v })}
            />
          </Row>
          <Row label="Difficulty">
            <select
              value={difficulty}
              onChange={(e) => onChange({ ...draft, difficulty: pigDifficulty(e.target.value) })}
            >
              {PIG_DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {PIG_DIFFICULTY_LABEL[d]} ({pigTarget(turns, d)} points)
                </option>
              ))}
            </select>
          </Row>
        </>
      )
    }
    case 'maze':
      return (
        <>
          <CountField
            label="Cells per short side"
            options={MAZE_SIZE_OPTIONS}
            random={draft.random}
            // A draft from a share code may carry a size the list doesn't offer.
            min={clampMazeSize(draft.minSize)}
            max={clampMazeSize(draft.maxSize)}
            setRandom={(r) =>
              onChange({ ...draft, random: r, maxSize: r ? draft.maxSize : draft.minSize })
            }
            setSingle={(v) => onChange({ ...draft, minSize: v, maxSize: v })}
            setMin={(v) => onChange({ ...draft, minSize: v, maxSize: Math.max(v, draft.maxSize) })}
            setMax={(v) => onChange({ ...draft, minSize: Math.min(v, draft.minSize), maxSize: v })}
          />
          <CountField
            label="Keys to find"
            options={MAZE_KEY_OPTIONS}
            random={draft.keysRandom}
            min={clampKeys(draft.minKeys)}
            max={clampKeys(draft.maxKeys)}
            setRandom={(r) =>
              onChange({ ...draft, keysRandom: r, maxKeys: r ? draft.maxKeys : draft.minKeys })
            }
            setSingle={(v) => onChange({ ...draft, minKeys: v, maxKeys: v })}
            setMin={(v) => onChange({ ...draft, minKeys: v, maxKeys: Math.max(v, draft.maxKeys) })}
            setMax={(v) => onChange({ ...draft, minKeys: Math.min(v, draft.minKeys), maxKeys: v })}
          />
          <Row label="Fog closes in">
            <label className="modal-checkbox">
              <input
                type="checkbox"
                checked={draft.forget}
                onChange={(e) => onChange({ ...draft, forget: e.target.checked })}
              />
              Hide again what is out of sight
            </label>
          </Row>
        </>
      )
  }
}

type SlotsDraft = Extract<TaskDraft, { kind: 'slots' }>

/**
 * The slot machine's fields: the goal, and the wheel. The wheel is the faces
 * each symbol has, set by hand or from a preset. A wheel takes only so high a
 * goal, so the goal field stops at that.
 */
function SlotsFields({ draft, onChange }: { draft: SlotsDraft; onChange: (d: TaskDraft) => void }) {
  // A draft from a share code may carry values the fields don't offer.
  const faces = clampFaces(draft.faces)
  const sticky = draft.sticky !== false
  const takeAll = draft.takeAll === true
  const total = facesTotal(faces)
  const shown = (goal: number) =>
    Math.max(1, Math.min(SLOT_MAX_GOAL, Number.isFinite(goal) ? Math.floor(goal) : 1))
  const minGoal = shown(Math.min(draft.minGoal, draft.maxGoal))
  const maxGoal = shown(Math.max(draft.minGoal, draft.maxGoal))
  // Any goal goes, however long it takes, but not one the wheel's skulls keep out of reach.
  const problem = slotsProblem(faces, sticky, takeAll, maxGoal)
  const preset = matchPreset(faces, sticky)

  return (
    <>
      <CountField
        label="Points to reach"
        limit={SLOT_MAX_GOAL}
        random={draft.goalRandom}
        min={minGoal}
        max={maxGoal}
        setRandom={(r) => onChange({ ...draft, goalRandom: r, minGoal, maxGoal: r ? maxGoal : minGoal })}
        setSingle={(v) => onChange({ ...draft, minGoal: v, maxGoal: v })}
        setMin={(v) => onChange({ ...draft, minGoal: v, maxGoal: Math.max(v, maxGoal) })}
        setMax={(v) => onChange({ ...draft, minGoal: Math.min(v, minGoal), maxGoal: v })}
      />
      <ModalSection label="Wheel" />
      <Row label="Start from">
        {SLOT_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className="wheel-preset"
            aria-pressed={preset === p && takeAll === presetTakesAll(p)}
            onClick={() =>
              onChange({ ...draft, faces: presetFaces(p, sticky), takeAll: presetTakesAll(p) })
            }
          >
            {SLOT_PRESET_LABEL[p]}
          </button>
        ))}
      </Row>
      <Row label={`Faces (${total} a wheel)`}>
        <div className="slots-faces">
          {SLOT_SYMBOLS.map((symbol) => (
            <label key={symbol} className="slots-face">
              <span className={`slots-glyph ${symbol}`} aria-hidden="true">
                {SLOT_GLYPH[symbol]}
              </span>
              {SLOT_SYMBOL_NAME[symbol][1]}
              <NumberInput
                value={faces[symbol]}
                min={0}
                // No more than the wheel can carry in all.
                max={Math.min(SLOT_MAX_SYMBOL_FACES, faces[symbol] + SLOT_MAX_FACES - total)}
                onChange={(v) => onChange({ ...draft, faces: { ...faces, [symbol]: v } })}
              />
            </label>
          ))}
        </div>
      </Row>
      <Row label="Keys">
        <label className="modal-checkbox">
          <input
            type="checkbox"
            checked={sticky}
            onChange={(e) =>
              onChange({
                ...draft,
                sticky: e.target.checked,
                // A preset has a second key on each wheel when keys don't stick:
                // a wheel that is still a preset stays that preset.
                faces: preset ? presetFaces(preset, e.target.checked) : faces,
              })
            }
          />
          A key that lands stays for the next spin
        </label>
      </Row>
      <Row label="Three skulls">
        <label className="modal-checkbox">
          <input
            type="checkbox"
            checked={takeAll}
            onChange={(e) => onChange({ ...draft, takeAll: e.target.checked })}
          />
          Take every point, not half
        </label>
      </Row>
      {total > 0 && (
        <details className="slots-pays-details">
          <summary>What the wheel pays</summary>
          <SlotPays rules={slotRules(faces, sticky, takeAll)} />
        </details>
      )}
      {problem && <p className="modal-validation">{problem}</p>}
    </>
  )
}

type WheelDraft = Extract<TaskDraft, { kind: 'wheel' }>

/** The wheel of fortune's fields: spins, the wedge list with a preview, and options. */
function WheelFields({
  draft,
  onChange,
}: {
  draft: WheelDraft
  onChange: (d: TaskDraft) => void
}) {
  const rows = draft.segments
  const { minSpins, maxSpins, cap, blind } = draft
  const count = wedgeCount(rows)
  const problem = wheelProblem(rows)
  const wheel = useMemo(() => buildWheel(rows, blind), [rows, blind])

  const setRows = (segments: WheelSegmentDraft[]) => onChange({ ...draft, segments })
  const setRow = (i: number, patch: Partial<WheelSegmentDraft>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  return (
    <>
      <CountField
        label="Spins"
        limit={WHEEL_MAX_SPINS}
        random={draft.spinsRandom}
        min={minSpins}
        max={maxSpins}
        setRandom={(r) =>
          onChange({ ...draft, spinsRandom: r, maxSpins: r ? maxSpins : minSpins })
        }
        setSingle={(v) => onChange({ ...draft, minSpins: v, maxSpins: v })}
        setMin={(v) => onChange({ ...draft, minSpins: v, maxSpins: Math.max(v, maxSpins) })}
        setMax={(v) => onChange({ ...draft, minSpins: Math.min(v, minSpins), maxSpins: v })}
      />
      <ModalSection label="Wedges" />
      <Row label="Start from">
        {(Object.keys(WHEEL_PRESETS) as WheelPreset[]).map((preset) => (
          <button
            key={preset}
            type="button"
            className="wheel-preset"
            onClick={() => setRows(WHEEL_PRESETS[preset].rows())}
          >
            {WHEEL_PRESETS[preset].label}
          </button>
        ))}
      </Row>
      <div className="wheel-editor-preview">
        <WheelFace segments={wheel} />
      </div>
      <div className="wheel-rows">
        {rows.map((r, i) => {
          const multiplier = clampMultiplier(r.multiplier)
          // A draft from a share code may carry a multiplier the list lacks.
          const multipliers =
            multiplier === 1 || WHEEL_MULTIPLIERS.includes(multiplier)
              ? WHEEL_MULTIPLIERS
              : [...WHEEL_MULTIPLIERS, multiplier].sort((a, b) => a - b)
          return (
            <div key={i} className="wheel-row">
              <select
                aria-label="Add or take off time"
                value={r.subtract ? 'subtract' : 'add'}
                onChange={(e) => setRow(i, { subtract: e.target.value === 'subtract' })}
              >
                <option value="add">+ time</option>
                <option value="subtract">− time</option>
              </select>
              <NumberInput value={r.amount} min={0} onChange={(v) => setRow(i, { amount: v })} />
              <UnitSelect value={r.unit} onChange={(u) => setRow(i, { unit: u })} />
              <select
                aria-label="Multiplier"
                title="Multiplier on the final total (×1 is none)"
                value={String(multiplier)}
                onChange={(e) => setRow(i, { multiplier: Number(e.target.value) })}
              >
                <option value="1">×1</option>
                {multipliers.map((m) => (
                  <option key={m} value={String(m)}>
                    {multiplierLabel(m)}
                  </option>
                ))}
              </select>
              <label className="flow-random">
                <input
                  type="checkbox"
                  checked={r.spinAgain}
                  onChange={(e) => setRow(i, { spinAgain: e.target.checked })}
                />
                spin again
              </label>
              {!blind && (
                <label className="flow-random">
                  <input
                    type="checkbox"
                    checked={r.mystery}
                    onChange={(e) => setRow(i, { mystery: e.target.checked })}
                  />
                  mystery
                </label>
              )}
              <span className="wheel-row-copies">
                <NumberInput
                  value={r.copies}
                  // Whatever room the other rows leave on the wheel.
                  max={Math.max(1, WHEEL_MAX_SEGMENTS - (count - r.copies))}
                  onChange={(v) => setRow(i, { copies: v })}
                />
                <span className="flow-unit">{r.copies === 1 ? 'wedge' : 'wedges'}</span>
              </span>
              <button
                type="button"
                className="wheel-row-remove"
                aria-label="Remove wedge"
                disabled={rows.length <= 1}
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
              >
                ✕
              </button>
            </div>
          )
        })}
        <div className="wheel-rows-foot">
          <button
            type="button"
            disabled={count >= WHEEL_MAX_SEGMENTS}
            onClick={() => setRows([...rows, newWheelRow()])}
          >
            + Add wedge
          </button>
          <span className="flow-unit">
            {count} of {WHEEL_MAX_SEGMENTS} wedges
          </span>
        </div>
      </div>
      {problem && <p className="modal-validation">{problem}</p>}
      <ModalSection label="Options" />
      <Row label="Blind wheel">
        <label className="modal-checkbox">
          <input
            type="checkbox"
            checked={blind}
            onChange={(e) => onChange({ ...draft, blind: e.target.checked })}
          />
          Hide every wedge until it is landed on
        </label>
      </Row>
      <Row label="Longest wait">
        <label className="modal-checkbox">
          <input
            type="checkbox"
            checked={cap.enabled}
            onChange={(e) => onChange({ ...draft, cap: { ...cap, enabled: e.target.checked } })}
          />
          Cap the wait
        </label>
        {cap.enabled && (
          <>
            <NumberInput
              value={cap.amount}
              onChange={(v) => onChange({ ...draft, cap: { ...cap, amount: v } })}
            />
            <UnitSelect
              value={cap.unit}
              onChange={(u) => onChange({ ...draft, cap: { ...cap, unit: u } })}
            />
          </>
        )}
      </Row>
      <ModalSection label="Display" />
      <SlideshowField
        value={draft.slideshow}
        onChange={(s) => onChange({ ...draft, slideshow: s })}
      />
    </>
  )
}

function ModalSection({ label }: { label: string }) {
  return <div className="modal-section">{label}</div>
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="modal-row">
      <span className="modal-row-label">{label}</span>
      <div className="modal-row-controls">{children}</div>
    </div>
  )
}

function CountField({
  label,
  options,
  limit,
  random,
  min,
  max,
  setRandom,
  setSingle,
  setMin,
  setMax,
}: {
  label: string
  options?: readonly number[]
  /** The largest count that can be typed in (number fields only). */
  limit?: number
  random: boolean
  min: number
  max: number
  setRandom: (r: boolean) => void
  setSingle: (v: number) => void
  setMin: (v: number) => void
  setMax: (v: number) => void
}) {
  const field = (value: number, on: (v: number) => void) =>
    options ? (
      <OptionSelect options={options} value={value} onChange={on} />
    ) : (
      <NumberInput value={value} max={limit} onChange={on} />
    )
  return (
    <Row label={label}>
      {random ? (
        <>
          {field(min, setMin)}
          <span className="flow-dash">–</span>
          {field(max, setMax)}
        </>
      ) : (
        field(min, setSingle)
      )}
      <RandomToggle checked={random} onChange={setRandom} />
    </Row>
  )
}

function DurationField({
  label,
  random,
  minAmount,
  maxAmount,
  unit,
  setRandom,
  setSingle,
  setRange,
  setUnit,
}: {
  label: string
  random: boolean
  minAmount: number
  maxAmount: number
  unit: DurationUnit
  setRandom: (r: boolean) => void
  setSingle: (v: number) => void
  setRange: (min: number, max: number) => void
  setUnit: (u: DurationUnit) => void
}) {
  return (
    <Row label={label}>
      {random ? (
        <RangeInputs min={minAmount} max={maxAmount} onChange={setRange} />
      ) : (
        <NumberInput value={minAmount} onChange={setSingle} />
      )}
      <UnitSelect value={unit} onChange={setUnit} />
      <RandomToggle checked={random} onChange={setRandom} />
    </Row>
  )
}

function SlideshowField({
  value,
  onChange,
}: {
  value: SlideshowDraft
  onChange: (s: SlideshowDraft) => void
}) {
  return (
    <Row label="Slideshow">
      <label className="modal-checkbox">
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        Show background images
      </label>
      {value.enabled && (
        <select
          value={value.interval}
          onChange={(e) => onChange({ ...value, interval: e.target.value as SlideInterval })}
        >
          <option value="fast">Fast (10s)</option>
          <option value="medium">Normal (30s)</option>
          <option value="slow">Slow (60s)</option>
        </select>
      )}
    </Row>
  )
}

function PunishmentField({
  value,
  onChange,
}: {
  value: Punishment
  onChange: (p: Punishment) => void
}) {
  return (
    <>
      <Row label="Action">
        <select
          value={value.mode}
          onChange={(e) => {
            if (e.target.value === 'reset') {
              onChange({ mode: 'reset' })
            } else {
              // Default when toggling to penalty: 5 seconds, fixed.
              const prev = value.mode === 'penalty' ? value : null
              onChange({
                mode: 'penalty',
                random: prev?.random ?? false,
                minAmount: prev?.minAmount ?? 5,
                maxAmount: prev?.maxAmount ?? 5,
                unit: prev?.unit ?? 'seconds',
              })
            }
          }}
        >
          <option value="reset">Reset to zero</option>
          <option value="penalty">Subtract time</option>
        </select>
      </Row>
      {value.mode === 'penalty' && (
        <Row label="Time lost per failure">
          {value.random ? (
            <RangeInputs
              min={value.minAmount}
              max={value.maxAmount}
              onChange={(min, max) => onChange({ ...value, minAmount: min, maxAmount: max })}
            />
          ) : (
            <NumberInput
              value={value.minAmount}
              onChange={(v) => onChange({ ...value, minAmount: v, maxAmount: v })}
            />
          )}
          <UnitSelect value={value.unit} onChange={(u) => onChange({ ...value, unit: u })} />
          <RandomToggle
            checked={value.random}
            onChange={(r) =>
              onChange({
                ...value,
                random: r,
                maxAmount: r ? value.maxAmount : value.minAmount,
              })
            }
          />
        </Row>
      )}
    </>
  )
}

function SequencePunishmentField({
  value,
  onChange,
}: {
  value: SequencePunishment
  onChange: (p: SequencePunishment) => void
}) {
  return (
    <>
      <Row label="Action">
        <select
          value={value.mode}
          onChange={(e) => {
            if (e.target.value === 'reset') {
              onChange({ mode: 'reset' })
            } else {
              onChange({ mode: 'penalty', steps: value.mode === 'penalty' ? value.steps : 1 })
            }
          }}
        >
          <option value="reset">Reset to start length</option>
          <option value="penalty">Go back N steps</option>
        </select>
      </Row>
      {value.mode === 'penalty' && (
        <Row label="Steps lost per mistake">
          <NumberInput
            value={value.steps}
            min={1}
            onChange={(v) => onChange({ mode: 'penalty', steps: v })}
          />
        </Row>
      )}
    </>
  )
}

function SteadyPunishmentField({
  value,
  onChange,
}: {
  value: SteadyPunishment
  onChange: (p: SteadyPunishment) => void
}) {
  return (
    <>
      <Row label="Action">
        <select
          value={value.mode}
          onChange={(e) => {
            if (e.target.value === 'reset') {
              onChange({ mode: 'reset' })
            } else {
              onChange({ mode: 'penalty', percent: value.mode === 'penalty' ? value.percent : 25 })
            }
          }}
        >
          <option value="reset">Restart from beginning</option>
          <option value="penalty">Lose progress (%)</option>
        </select>
      </Row>
      {value.mode === 'penalty' && (
        <Row label="Progress lost (%)">
          <NumberInput
            value={value.percent}
            min={1}
            onChange={(v) => onChange({ mode: 'penalty', percent: Math.min(100, v) })}
          />
        </Row>
      )}
    </>
  )
}
