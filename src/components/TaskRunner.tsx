import { useEffect, useRef } from 'react'
import type { LockMeta } from '../hooks/useLockbox'
import type { TaskResult } from '../lib/tasks'
import { JigsawTask2 } from './JigsawTask2'
import { SlidingTask } from './SlidingTask'
import { MemoryTask } from './MemoryTask'
import { TypingTask } from './TypingTask'
import { HoldTask } from './HoldTask'
import { FocusTask } from './FocusTask'
import { TapTask } from './TapTask'
import { SequenceTask } from './SequenceTask'
import { SteadyTask } from './SteadyTask'
import { SlotsLegacyTask } from './SlotsLegacyTask'
import { SlotsTask } from './SlotsTask'
import { BlackjackTask } from './BlackjackTask'
import { ScratchTask } from './ScratchTask'
import { MinesTask } from './MinesTask'
import { RotateTask } from './RotateTask'
import { LightsTask } from './LightsTask'
import { PigTask } from './PigTask'
import { MazeTask } from './MazeTask'
import { TimedWait } from './TimedWait'
import { WheelTask } from './WheelTask'

interface TaskRunnerProps {
  meta: LockMeta
  /** Mark the active task complete and advance the series. */
  onTaskComplete: (result: TaskResult) => Promise<void>
  /** Trusted current time once `timeVerified` (for `wait` countdowns). */
  now: number
  timeVerified: boolean
}

/**
 * Runs the task series that gates the reveal: renders the current task, and the
 * task signals completion to advance. When every task is done, the parent
 * (useLockbox) decrypts and the revealed view takes over.
 */
export function TaskRunner({ meta, onTaskComplete, now, timeVerified }: TaskRunnerProps) {
  const { tasks, completedCount } = meta
  const current = tasks[completedCount]
  const { hideMode } = meta.options
  const shouldHideTimer = (random: boolean) =>
    hideMode === 'hide-all' || (hideMode === 'hide-random' && random)
  const hideDetails = hideMode === 'hide-all'

  // Track when the current task was mounted so we can report duration. The
  // start is reset in an effect (rather than during render) to keep this
  // component pure — Date.now is a side effect.
  const taskStartRef = useRef(0)
  useEffect(() => {
    taskStartRef.current = Date.now()
  }, [completedCount])

  // A task that outlives a reload measures its own time, since the start
  // taken here is lost with the page. `elapsedMs` is that measure, if it has one.
  const finish = (
    errors: number,
    tally: Pick<TaskResult, 'spins' | 'hands' | 'tickets' | 'rounds'> = {},
    elapsedMs?: number | null,
  ) => {
    onTaskComplete({
      kind: current.kind,
      durationMs: elapsedMs ?? Date.now() - taskStartRef.current,
      errors,
      ...tally,
    })
  }
  const handleComplete = (errors: number) => finish(errors)

  if (!current) {
    return (
      <div className="panel locked-panel">
        <h2>Releasing…</h2>
        <p className="panel-note">All tasks complete — your combination is being revealed.</p>
      </div>
    )
  }

  const nextLabel = completedCount === tasks.length - 1 ? 'Unlock' : 'Next task'
  const key = completedCount // fresh mount per task
  const persistKey = `${meta.lockedAt}:${completedCount}`

  switch (current.kind) {
    case 'jigsaw':
      return (
        <JigsawTask2
          key={key}
          imageId={current.imageId}
          pieces={current.pieces}
          rotate={current.rotate ?? false}
          persistKey={persistKey}
          nextLabel={nextLabel}
          onComplete={handleComplete}
        />
      )
    case 'sliding':
      return (
        <div className="task-runner">
          <SlidingTask
            key={key}
            imageId={current.imageId}
            size={current.size}
            assist={current.assist}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'memory':
      return (
        <div className="task-runner">
          <MemoryTask
            key={key}
            imageIds={current.imageIds}
            mismatchMs={current.mismatchMs}
            guessDelayMs={current.guessDelayMs ?? 0}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'typing':
      return (
        <div className="task-runner">
          <TypingTask
            key={key}
            line={current.line}
            reps={current.reps}
            minPenaltyReps={current.minPenaltyReps}
            maxPenaltyReps={current.maxPenaltyReps}
            hideTimer={shouldHideTimer(current.random)}
            hideDetails={hideDetails}
            slideMs={current.slideMs}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'wait':
      return (
        <div className="task-runner">
          <TimedWait
            key={key}
            durationMs={current.durationMs}
            now={now}
            timeVerified={timeVerified}
            hideTimer={shouldHideTimer(current.random)}
            slideMs={current.slideMs}
            persistKey={persistKey}
            nextLabel={nextLabel}
            onComplete={(elapsedMs) => finish(0, {}, elapsedMs)}
          />
        </div>
      )
    case 'hold':
      return (
        <div className="task-runner">
          <HoldTask
            key={key}
            durationMs={current.durationMs}
            hideTimer={shouldHideTimer(current.random)}
            hideDetails={hideDetails}
            punishment={current.punishment}
            speed={current.speed}
            size={current.size}
            slideMs={current.slideMs}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'focus':
      return (
        <div className="task-runner">
          <FocusTask
            key={key}
            durationMs={current.durationMs}
            hideTimer={shouldHideTimer(current.random)}
            hideDetails={hideDetails}
            punishment={current.punishment}
            sensitivity={current.sensitivity}
            requireFace={current.requireFace}
            requireTabFocus={current.requireTabFocus}
            showCamera={current.showCamera}
            slideMs={current.slideMs}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'sequence':
      return (
        <div className="task-runner">
          <SequenceTask
            key={key}
            imageIds={current.imageIds}
            startLength={current.startLength}
            targetLength={current.targetLength}
            flashMs={current.flashMs}
            punishment={current.punishment}
            hideDetails={hideDetails}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'tap':
      return (
        <div className="task-runner">
          <TapTask
            key={key}
            durationMs={current.durationMs}
            hideTimer={shouldHideTimer(current.random)}
            hideDetails={hideDetails}
            punishment={current.punishment}
            intervalMs={current.intervalMs}
            windowMs={current.windowMs}
            slideMs={current.slideMs}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'steady':
      return (
        <div className="task-runner">
          <SteadyTask
            key={key}
            difficulty={current.difficulty}
            punishment={current.punishment}
            hideDetails={hideDetails}
            slideMs={current.slideMs}
            nextLabel={nextLabel}
            onComplete={handleComplete}
          />
        </div>
      )
    case 'slots':
      // A lock from before the point goal has no rules: it runs the machine it was made for.
      return (
        <div className="task-runner">
          {'rules' in current ? (
            <SlotsTask
              key={key}
              imageIds={current.imageIds}
              goal={current.goal}
              rules={current.rules}
              hideTarget={shouldHideTimer(current.random)}
              persistKey={persistKey}
              nextLabel={nextLabel}
              // A slot machine has no mistakes to count; its log entry is the spins.
              onComplete={(spins, elapsedMs) => finish(0, { spins }, elapsedMs)}
            />
          ) : (
            <SlotsLegacyTask
              key={key}
              imageIds={current.imageIds}
              faces={current.faces}
              jackpots={current.jackpots}
              hideTarget={shouldHideTimer(current.random)}
              persistKey={persistKey}
              nextLabel={nextLabel}
              onComplete={(spins) => finish(0, { spins })}
            />
          )}
        </div>
      )
    case 'wheel':
      return (
        <div className="task-runner">
          <WheelTask
            key={key}
            segments={current.segments}
            landed={current.landed}
            spins={current.spins}
            capMs={current.capMs}
            hideSpins={shouldHideTimer(current.random)}
            // The wait was built in plain sight, so only hide-all hides it.
            hideTotal={hideDetails}
            slideMs={current.slideMs}
            now={now}
            timeVerified={timeVerified}
            persistKey={persistKey}
            nextLabel={nextLabel}
            onComplete={(spins, elapsedMs) => finish(0, { spins }, elapsedMs)}
          />
        </div>
      )
    case 'blackjack':
      return (
        <div className="task-runner">
          <BlackjackTask
            key={key}
            imageIds={current.imageIds}
            wins={current.wins}
            decks={current.decks}
            onLoss={current.onLoss}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            // A lost hand is not a mistake; the log entry is the hands played.
            onComplete={(hands, elapsedMs) => finish(0, { hands }, elapsedMs)}
          />
        </div>
      )
    case 'scratch':
      return (
        <div className="task-runner">
          <ScratchTask
            key={key}
            imageIds={current.imageIds}
            wins={current.wins}
            marks={current.marks}
            oneIn={current.oneIn}
            speed={current.speed}
            coin={current.coin}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            // A losing ticket is not a mistake; the log entry is the tickets scratched.
            onComplete={(tickets, elapsedMs) => finish(0, { tickets }, elapsedMs)}
          />
        </div>
      )
    case 'mines':
      return (
        <div className="task-runner">
          <MinesTask
            key={key}
            imageIds={current.imageIds}
            boards={current.boards}
            cols={current.cols}
            rows={current.rows}
            mines={current.mines}
            lives={current.lives}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            // The errors are the mines hit, over every board.
            onComplete={(errors, elapsedMs) => finish(errors, {}, elapsedMs)}
          />
        </div>
      )
    case 'rotate':
      return (
        <div className="task-runner">
          <RotateTask
            key={key}
            imageId={current.imageId}
            size={current.size}
            assist={current.assist}
            persistKey={persistKey}
            nextLabel={nextLabel}
            onComplete={(errors, elapsedMs) => finish(errors, {}, elapsedMs)}
          />
        </div>
      )
    case 'lights':
      return (
        <div className="task-runner">
          <LightsTask
            key={key}
            imageId={current.imageId}
            size={current.size}
            presses={current.presses}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            onComplete={(errors, elapsedMs) => finish(errors, {}, elapsedMs)}
          />
        </div>
      )
    case 'pig':
      return (
        <div className="task-runner">
          <PigTask
            key={key}
            imageIds={current.imageIds}
            rounds={current.rounds}
            target={current.target}
            turns={current.turns}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            // A lost round is not a mistake; the log entry is the rounds played.
            onComplete={(rounds, elapsedMs) => finish(0, { rounds }, elapsedMs)}
          />
        </div>
      )
    case 'maze':
      return (
        <div className="task-runner">
          <MazeTask
            key={key}
            imageId={current.imageId}
            size={current.size}
            seed={current.seed}
            keys={current.keys}
            forget={current.forget}
            hideTarget={shouldHideTimer(current.random)}
            persistKey={persistKey}
            nextLabel={nextLabel}
            onComplete={(errors, elapsedMs) => finish(errors, {}, elapsedMs)}
          />
        </div>
      )
  }
}
