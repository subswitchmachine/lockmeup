import type { TaskSpec } from '../lib/tasks'
import { BlackjackTask } from './BlackjackTask'
import { ScratchTask } from './ScratchTask'
import { MinesTask } from './MinesTask'
import { RotateTask } from './RotateTask'
import { LightsTask } from './LightsTask'
import { PigTask } from './PigTask'
import { MazeTask } from './MazeTask'
import { trustedNow } from '../lib/trustedTime'
import { useNow } from '../hooks/useNow'
import { FocusTask } from './FocusTask'
import { HoldTask } from './HoldTask'
import { TapTask } from './TapTask'
import { SequenceTask } from './SequenceTask'
import { JigsawTask2 } from './JigsawTask2'
import { MemoryTask } from './MemoryTask'
import { SlidingTask } from './SlidingTask'
import { SlotsLegacyTask } from './SlotsLegacyTask'
import { SlotsTask } from './SlotsTask'
import { SteadyTask } from './SteadyTask'
import { TimedWait } from './TimedWait'
import { TypingTask } from './TypingTask'
import { WheelTask } from './WheelTask'

interface PreviewScreenProps {
  spec: TaskSpec
  onExit: () => void
}

/**
 * Try a single task without locking anything. Mirrors the full-screen layout of
 * the locked puzzle screen, with a "Back" button that returns to the builder.
 * Completing the task also exits.
 */
export function PreviewScreen({ spec, onExit }: PreviewScreenProps) {
  return (
    <div className="puzzle-screen">
      <header className="puzzle-topbar">
        <div className="puzzle-topbar-left">
          <button type="button" onClick={onExit} className="puzzle-topbar-back">
            ← Back
          </button>
        </div>
        <div className="puzzle-topbar-center">
          <span className="puzzle-topbar-step">Preview</span>
        </div>
        <div className="puzzle-topbar-right" />
      </header>
      <main className="puzzle-stage">
        <PreviewBody spec={spec} onExit={onExit} />
      </main>
    </div>
  )
}

function PreviewBody({ spec, onExit }: { spec: TaskSpec; onExit: () => void }) {
  const nextLabel = 'Done'
  // Only the timed wait needs `now` — hold/focus tick internally on the local
  // clock. Ticking is harmless for the others.
  const tick = useNow(true)
  const now = trustedNow() ?? tick

  switch (spec.kind) {
    case 'jigsaw':
      return (
        <JigsawTask2
          imageId={spec.imageId}
          pieces={spec.pieces}
          rotate={spec.rotate ?? false}
          nextLabel={nextLabel}
          onComplete={onExit}
        />
      )
    case 'sliding':
      return (
        <div className="task-runner">
          <SlidingTask
            imageId={spec.imageId}
            size={spec.size}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'memory':
      return (
        <div className="task-runner">
          <MemoryTask
            imageIds={spec.imageIds}
            mismatchMs={spec.mismatchMs}
            guessDelayMs={spec.guessDelayMs ?? 0}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'typing':
      return (
        <div className="task-runner">
          <TypingTask line={spec.line} reps={spec.reps} minPenaltyReps={spec.minPenaltyReps} maxPenaltyReps={spec.maxPenaltyReps} hideTimer={false} hideDetails={false} slideMs={spec.slideMs} nextLabel={nextLabel} onComplete={onExit} />
        </div>
      )
    case 'wait':
      return (
        <div className="task-runner">
          {/* No key to save under, so the wait begins at once; a preview
              doesn't need the time verified either. */}
          <TimedWait
            durationMs={spec.durationMs}
            now={now}
            timeVerified
            hideTimer={false}
            slideMs={spec.slideMs}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'hold':
      return (
        <div className="task-runner">
          <HoldTask
            durationMs={spec.durationMs}
            hideTimer={false}
            hideDetails={false}
            punishment={spec.punishment}
            speed={spec.speed}
            size={spec.size}
            slideMs={spec.slideMs}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'focus':
      return (
        <div className="task-runner">
          <FocusTask
            durationMs={spec.durationMs}
            hideTimer={false}
            hideDetails={false}
            punishment={spec.punishment}
            sensitivity={spec.sensitivity}
            requireFace={spec.requireFace}
            requireTabFocus={spec.requireTabFocus}
            showCamera={spec.showCamera}
            slideMs={spec.slideMs}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'sequence':
      return (
        <div className="task-runner">
          <SequenceTask
            imageIds={spec.imageIds}
            startLength={spec.startLength}
            targetLength={spec.targetLength}
            flashMs={spec.flashMs}
            punishment={spec.punishment}
            hideDetails={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'tap':
      return (
        <div className="task-runner">
          <TapTask
            durationMs={spec.durationMs}
            hideTimer={false}
            hideDetails={false}
            punishment={spec.punishment}
            intervalMs={spec.intervalMs}
            windowMs={spec.windowMs}
            slideMs={spec.slideMs}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'steady':
      return (
        <div className="task-runner">
          <SteadyTask
            difficulty={spec.difficulty}
            punishment={spec.punishment}
            hideDetails={false}
            slideMs={spec.slideMs}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'slots':
      return (
        <div className="task-runner">
          {'rules' in spec ? (
            <SlotsTask
              imageIds={spec.imageIds}
              goal={spec.goal}
              rules={spec.rules}
              hideTarget={false}
              nextLabel={nextLabel}
              onComplete={onExit}
            />
          ) : (
            <SlotsLegacyTask
              imageIds={spec.imageIds}
              faces={spec.faces}
              jackpots={spec.jackpots}
              hideTarget={false}
              nextLabel={nextLabel}
              onComplete={onExit}
            />
          )}
        </div>
      )
    case 'wheel':
      return (
        <div className="task-runner">
          <WheelTask
            segments={spec.segments}
            landed={spec.landed}
            spins={spec.spins}
            capMs={spec.capMs}
            hideSpins={false}
            hideTotal={false}
            slideMs={spec.slideMs}
            now={now}
            timeVerified
            preview
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'blackjack':
      return (
        <div className="task-runner">
          <BlackjackTask
            imageIds={spec.imageIds}
            wins={spec.wins}
            decks={spec.decks}
            onLoss={spec.onLoss}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'scratch':
      return (
        <div className="task-runner">
          <ScratchTask
            imageIds={spec.imageIds}
            wins={spec.wins}
            marks={spec.marks}
            oneIn={spec.oneIn}
            speed={spec.speed}
            coin={spec.coin}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'mines':
      return (
        <div className="task-runner">
          <MinesTask
            imageIds={spec.imageIds}
            boards={spec.boards}
            cols={spec.cols}
            rows={spec.rows}
            mines={spec.mines}
            lives={spec.lives}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'rotate':
      return (
        <div className="task-runner">
          <RotateTask
            imageId={spec.imageId}
            size={spec.size}
            assist={spec.assist}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'lights':
      return (
        <div className="task-runner">
          <LightsTask
            imageId={spec.imageId}
            size={spec.size}
            presses={spec.presses}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'pig':
      return (
        <div className="task-runner">
          <PigTask
            imageIds={spec.imageIds}
            rounds={spec.rounds}
            target={spec.target}
            turns={spec.turns}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
    case 'maze':
      return (
        <div className="task-runner">
          <MazeTask
            imageId={spec.imageId}
            size={spec.size}
            seed={spec.seed}
            keys={spec.keys}
            forget={spec.forget}
            hideTarget={false}
            nextLabel={nextLabel}
            onComplete={onExit}
          />
        </div>
      )
  }
}
