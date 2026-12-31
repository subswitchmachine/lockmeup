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
import { flushPendingEdits } from '../lib/flowUtils'
import {
  BJ_DECK_OPTIONS,
  BJ_MAX_WINS,
  clampDecks,
  describeBlackjack,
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
  describeScratch,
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
  describeMines,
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
  describePig,
  pigDifficulty,
  pigTarget,
} from '../lib/pig'
import { ROTATE_SIZE_OPTIONS, clampRotateSize } from '../lib/rotate'
import { SLOT_FACE_OPTIONS, clampFaces, describeSlotsOdds } from '../lib/slots'
import {
  WHEEL_MAX_SEGMENTS,
  WHEEL_MAX_SPINS,
  WHEEL_MULTIPLIERS,
  WHEEL_PRESETS,
  buildWheel,
  clampMultiplier,
  describeWheel,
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

const KIND_DESC: Record<TaskDraft['kind'], string> = {
  jigsaw: 'Reassemble a scrambled photo into the complete image, with an optional rotate-the-pieces twist.',
  sliding: 'Slide tiles on a grid to restore the original photo.',
  memory: 'Flip pairs of tiles to find every matching set.',
  typing: 'Type a phrase a set number of times.',
  wait: 'Simply wait out a timer before proceeding.',
  hold: 'Keep a moving circle inside a target zone for the set duration.',
  focus: 'Stay completely still — the webcam watches for movement.',
  tap: 'Tap a button on cue; miss the window and progress resets.',
  sequence: 'Watch tiles light up in a sequence, then reproduce it.',
  steady: 'Trace a path from start to end without touching the walls.',
  slots: 'Spin three wheels of images until three keys line up. Pure luck.',
  wheel: 'Spin a wheel a set number of times, then wait out the time it gives you.',
  blackjack: 'Play blackjack against the dealer until you have won enough hands.',
  scratch: 'Scratch tickets to find their hidden marks until enough of them have won.',
  mines: 'Open every square that hides no mine, using the numbers to work out where the mines are.',
  rotate: 'Turn the tiles of a cut-up photo until every one is the right way up.',
  lights: 'Put out every light on a grid, where each press also switches the lights next to it.',
  pig: 'Roll a die to build up a pot, and bank it before a 1 wipes it out. Reach the target before the turns run out.',
  maze: 'Find the way out of a maze hidden in fog, where only the passages next to you can be seen.',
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

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal-title">{title ?? KIND_TITLE[draft.kind]}</h2>
        {!title && <p className="modal-desc">{KIND_DESC[draft.kind]}</p>}
        <div className="modal-body">
          <Fields draft={draft} onChange={setDraft} />
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="primary" disabled={!isValid(draft)} onClick={handleSave}>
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
    case 'slots': {
      // A draft from a share code may carry a face count the dropdown lacks.
      const minFaces = clampFaces(draft.minFaces)
      const maxFaces = clampFaces(draft.maxFaces)
      return (
        <>
          <CountField
            label="Jackpots to win"
            random={draft.jackpotsRandom}
            min={draft.minJackpots}
            max={draft.maxJackpots}
            setRandom={(r) =>
              onChange({
                ...draft,
                jackpotsRandom: r,
                maxJackpots: r ? draft.maxJackpots : draft.minJackpots,
              })
            }
            setSingle={(v) => onChange({ ...draft, minJackpots: v, maxJackpots: v })}
            setMin={(v) =>
              onChange({ ...draft, minJackpots: v, maxJackpots: Math.max(v, draft.maxJackpots) })
            }
            setMax={(v) =>
              onChange({ ...draft, minJackpots: Math.min(v, draft.minJackpots), maxJackpots: v })
            }
          />
          <CountField
            label="Faces per wheel"
            options={SLOT_FACE_OPTIONS}
            random={draft.facesRandom}
            min={minFaces}
            max={maxFaces}
            setRandom={(r) =>
              onChange({ ...draft, facesRandom: r, minFaces, maxFaces: r ? maxFaces : minFaces })
            }
            setSingle={(v) => onChange({ ...draft, minFaces: v, maxFaces: v })}
            setMin={(v) => onChange({ ...draft, minFaces: v, maxFaces: Math.max(v, maxFaces) })}
            setMax={(v) => onChange({ ...draft, minFaces: Math.min(v, minFaces), maxFaces: v })}
          />
          <p className="modal-note">
            {describeSlotsOdds(draft)} One face on each wheel is the key, and the rest are images.
            These are averages: it is pure luck, so an unlucky run can take several times longer.
          </p>
        </>
      )
    }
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
          <p className="modal-note">
            {describeBlackjack(draft)} Hit, stand or double: a double counts twice, win or lose,
            and a push counts for nothing. These are averages for sound play, so a run of bad cards
            or bad calls can take several times longer.
          </p>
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
          <p className="modal-note">
            {describeScratch(draft)}{' '}
            {marks === 1
              ? 'Every ticket hides one mark somewhere under its coating: a key on a winning ticket, a cross on a losing one.'
              : `Every ticket hides ${marks} marks under its coating. On a winning ticket all are keys; on a losing ticket one is a cross. A ticket is settled when the cross turns up or every key is found.`}{' '}
            {scratchSpeed(draft.speed) !== 'none' &&
              'With a speed limit the coin moves at its own pace, however fast the finger does.'}
          </p>
        </>
      )
    }
    case 'mines': {
      // A draft from a share code may carry values the fields don't offer.
      const size = minesSize(draft.size)
      const density = minesDensity(draft.density)
      const lives = clampLives(draft.lives)
      const layout = minesLayout(size, density)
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
          <p className="modal-note">
            {describeMines(draft)} A board has {layout.mines} mines among{' '}
            {layout.cols * layout.rows} squares and starts with an area already open.{' '}
            {lives === 0
              ? 'The first mine hit loses the board, and a new one is dealt.'
              : `A board is lost at mine number ${lives + 1}, and a new one is dealt.`}{' '}
            Some boards can't be finished without a guess, so even careful play loses a few.
          </p>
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
          <p className="modal-note">
            The photo is cut into square tiles, each turned at random. A tap turns a tile a quarter
            turn clockwise. The long side gets as many tiles as the photo's shape calls for.
          </p>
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
          <p className="modal-note">
            A grid of lights covers the photo. Pressing a light switches it and the ones above,
            below and beside it, and the photo shows where a light is out. The puzzle is made by
            pressing that many lights on a dark board, so it can always be solved, in as many
            presses or fewer. More presses make it harder; a board is scrambled by at most half
            its lights.
          </p>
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
          <p className="modal-note">
            Every roll of 2 to 6 goes into the pot. Banking moves the pot to the score and ends the
            turn; a 1 empties the pot and ends the turn too. A round is won once the score and the
            pot together reach the target, and lost when the turns run out first. {describePig(draft)}{' '}
            A photo behind the table clears as the points come in. Every roll is fixed before it
            is shown, so reloading the page doesn't roll again.
          </p>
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
          <p className="modal-note">
            A maze lies over the photo, hidden in fog. Only the passages within two steps can be
            seen, and the photo shows wherever the fog has lifted. Move with the arrow keys, the
            buttons under the maze, or a swipe over the maze on a touch screen. With keys, the way
            out stays locked until every one has been picked up. With the fog closing in, the maze
            has to be remembered: only what is in sight stays clear.
          </p>
        </>
      )
  }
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
  const estimate = useMemo(
    () => describeWheel({ segments: rows, minSpins, maxSpins, cap }),
    [rows, minSpins, maxSpins, cap],
  )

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
      <p className="modal-note">
        {estimate} Multipliers apply once, to the final total. Every spin is decided when you
        lock, so the wheel can't be spun again for a better result.
      </p>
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
