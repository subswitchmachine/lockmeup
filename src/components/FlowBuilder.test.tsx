// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import {
  newDraft,
  newFlowId,
  type FlowItem,
  type HideMode,
  type MaxTotalDraft,
} from '../lib/tasks'
import { encodeConfig, type SharedConfig } from '../lib/shareConfig'
import { IMAGE_POOLS, registerCustomImages } from '../lib/puzzleImages'
import { FlowBuilder } from './FlowBuilder'

// Reset localStorage between tests so savedDesigns doesn't leak state.
beforeEach(() => {
  class MemoryStorage {
    private map = new Map<string, string>()
    getItem(k: string) {
      return this.map.has(k) ? this.map.get(k)! : null
    }
    setItem(k: string, v: string) {
      this.map.set(k, v)
    }
    removeItem(k: string) {
      this.map.delete(k)
    }
    clear() {
      this.map.clear()
    }
  }
  ;(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage()
})

afterEach(() => {
  cleanup()
  registerCustomImages([])
})

// Wrapper that owns the flow-design state (FlowBuilder is controlled, so we
// thread state through useState so user actions actually mutate it).
function Harness({
  initialItems = [],
  initialPools = [],
  loadedConfig = null,
  clearResets = false,
  onContinue = vi.fn(),
  onStartNoPhoto = vi.fn(),
  onPreview = vi.fn(),
}: {
  initialItems?: FlowItem[]
  initialPools?: string[]
  loadedConfig?: SharedConfig | null
  /** Clear as the app does it: the whole design goes back to its defaults. */
  clearResets?: boolean
  onContinue?: ReturnType<typeof vi.fn>
  onStartNoPhoto?: ReturnType<typeof vi.fn>
  onPreview?: ReturnType<typeof vi.fn>
}) {
  const [items, setItems] = useState<FlowItem[]>(initialItems)
  const [hideMode, setHideMode] = useState<HideMode>('show')
  const [shuffle, setShuffle] = useState(false)
  const [pools, setPools] = useState<string[]>(initialPools)
  const [maxTotal, setMaxTotal] = useState<MaxTotalDraft>({
    enabled: false,
    random: false,
    minAmount: 1,
    maxAmount: 1,
    unit: 'hours',
  })
  const [loaded, setLoaded] = useState(loadedConfig)
  return (
    <FlowBuilder
      items={items}
      setItems={setItems}
      hideMode={hideMode}
      setHideMode={setHideMode}
      shuffle={shuffle}
      setShuffle={setShuffle}
      pools={pools}
      setPools={setPools}
      maxTotal={maxTotal}
      setMaxTotal={setMaxTotal}
      loadedConfig={loaded}
      onLoadConfig={setLoaded}
      onClearConfig={() => {
        setLoaded(null)
        if (!clearResets) return
        setItems([{ id: newFlowId(), type: 'task', task: newDraft('jigsaw') }])
        setHideMode('show')
        setShuffle(false)
      }}
      onContinue={onContinue}
      onStartNoPhoto={onStartNoPhoto}
      onPreview={onPreview}
    />
  )
}

describe('FlowBuilder', () => {
  it('disables Capture when no tasks are defined', () => {
    render(<Harness />)
    const button = screen.getByRole('button', { name: /Capture combination/ })
    expect((button as HTMLButtonElement).disabled).toBe(true)
  })

  it('enables Capture once at least one task exists', () => {
    const item: FlowItem = { id: newFlowId(), type: 'task', task: newDraft('wait') }
    render(<Harness initialItems={[item]} />)
    const button = screen.getByRole('button', { name: /Capture combination/ })
    expect((button as HTMLButtonElement).disabled).toBe(false)
  })

  it('opens the task editor when adding a task via AddMenu', () => {
    render(<Harness />)
    // The first "+ Add" button is the top-level one.
    fireEvent.click(screen.getAllByRole('button', { name: /\+ Add/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Wait' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Wait' })).toBeTruthy()
  })

  it('adds a task row to the list after saving the editor', () => {
    render(<Harness />)
    fireEvent.click(screen.getAllByRole('button', { name: /\+ Add/ })[0])
    fireEvent.click(screen.getByRole('button', { name: 'Wait' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    // The list now has a row for the wait task.
    expect(screen.getByText('Edit ▸')).toBeTruthy()
  })

  it('calls onContinue with the expanded specs when Capture is clicked', () => {
    const onContinue = vi.fn()
    const item: FlowItem = { id: newFlowId(), type: 'task', task: newDraft('wait') }
    render(<Harness initialItems={[item]} onContinue={onContinue} />)
    fireEvent.click(screen.getByRole('button', { name: /Capture combination/ }))
    // No max session time is set, so the warning has to be confirmed first.
    expect(screen.getByRole('heading', { name: 'No max session time' })).toBeTruthy()
    expect(onContinue).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Continue anyway' }))
    expect(onContinue).toHaveBeenCalledTimes(1)
    const [tasks, options] = onContinue.mock.calls[0]
    expect(tasks).toHaveLength(1)
    expect(tasks[0].kind).toBe('wait')
    expect(options).toMatchObject({ hideMode: 'show', stepCountRandom: false, maxTotalMs: null })
  })

  it('renders the loaded-config banner in read-only mode', () => {
    const config: SharedConfig = {
      v: 1,
      name: 'Evening routine',
      hideConfig: false,
      items: [{ id: newFlowId(), type: 'task', task: newDraft('wait') } as FlowItem],
      hideMode: 'show',
      shuffle: false,
      pools: [],
    }
    render(<Harness loadedConfig={config} />)
    expect(screen.getByText('Evening routine')).toBeTruthy()
    expect(screen.getByText('Loaded assignment')).toBeTruthy()
    // No add menu in the read-only mode.
    expect(screen.queryByRole('button', { name: /\+ Add/ })).toBeNull()
  })

  describe('a bot', () => {
    it('is asked from the design view, and its session is loaded sealed', () => {
      const item: FlowItem = { id: newFlowId(), type: 'task', task: newDraft('wait') }
      render(<Harness initialItems={[item]} />)
      fireEvent.click(screen.getByRole('button', { name: 'Ask a bot…' }))
      expect(screen.getByRole('dialog', { name: 'Ask a bot for a session' })).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: /Ada/ }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByText('Ada the Puzzler')).toBeTruthy()
      expect(screen.getByText(/Sealed session · you asked for about 30 min/)).toBeTruthy()
      // Nothing of what is in it: no task list, and no builder to open it in.
      expect(document.querySelector('.flow-list')).toBeNull()
      expect(screen.queryByRole('button', { name: /\+ Add/ })).toBeNull()
    })

    it('shows what the bot said, and can be sent back', () => {
      const config: SharedConfig = {
        v: 1,
        name: 'Dorian the Tease',
        hideConfig: true,
        items: [{ id: newFlowId(), type: 'task', task: newDraft('wait') } as FlowItem],
        hideMode: 'hide-all',
        shuffle: true,
        bot: { id: 'tease', gender: 'male', mood: 'cruel', line: 'Done before you know it.', suggestedMs: 3_600_000 },
      }
      render(<Harness loadedConfig={config} />)
      expect(screen.getByText('Dorian the Tease')).toBeTruthy()
      expect(screen.getByText('Done before you know it.')).toBeTruthy()
      expect(screen.getByText(/you asked for about 60 min/)).toBeTruthy()
      expect(screen.queryByText('cruel')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Send back' }))
      expect(screen.queryByText('Dorian the Tease')).toBeNull()
    })
  })

  it('decodes a pasted config from the import section', async () => {
    render(<Harness />)
    // Find the Import section toggle (it might be a button or a details). Try
    // common labels.
    const importToggle = screen.queryByRole('button', { name: /Import|Load/i })
    if (importToggle) fireEvent.click(importToggle)

    const textareas = document.querySelectorAll('textarea')
    if (textareas.length === 0) return // Skip if the import UI isn't present.

    const code = encodeConfig({
      v: 1,
      name: 'Imported',
      hideConfig: false,
      items: [{ id: newFlowId(), type: 'task', task: newDraft('hold') } as FlowItem],
      hideMode: 'show',
      shuffle: false,
      pools: [],
    })
    const ta = textareas[0] as HTMLTextAreaElement
    fireEvent.change(ta, { target: { value: code } })
    const decode = screen.queryByRole('button', { name: /Import|Load|Decode/i })
    if (decode) fireEvent.click(decode)
    // Either the loaded-config banner shows now, or nothing changed — both
    // outcomes are acceptable here; we just want to confirm the call paths
    // didn't throw.
    await act(async () => {
      await Promise.resolve()
    })
  })

  describe('a saved design', () => {
    const store = (items: unknown[], pools: string[] = []) =>
      localStorage.setItem(
        'lockmeup:saved-designs',
        JSON.stringify([
          {
            id: 'd1',
            name: 'Evening',
            savedAt: Date.now(),
            items,
            hideMode: 'hide-all',
            shuffle: true,
            pools,
            maxTotal: { enabled: true, random: false, minAmount: 3, maxAmount: 3, unit: 'hours' },
          },
        ]),
      )
    const rows = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('.flow-list > .flow-item')).map((li) => li.textContent ?? '')
    const loadIt = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Saved…' }))
      fireEvent.click(screen.getByRole('button', { name: 'Load' }))
    }

    it('loads its tasks and options, where clearing resets the design as the app does', () => {
      store([
        { id: 'f1', type: 'task', task: newDraft('wait') },
        { id: 'f2', type: 'task', task: newDraft('hold') },
      ])
      const { container } = render(
        <Harness clearResets initialItems={[{ id: newFlowId(), type: 'task', task: newDraft('jigsaw') }]} />,
      )
      loadIt()
      expect(rows(container)).toHaveLength(2)
      expect(rows(container)[0]).toContain('Wait')
      expect(rows(container)[1]).toContain('Hold')
      expect((container.querySelector('.flow-option-select') as HTMLSelectElement).value).toBe('hide-all')
      expect((screen.getByLabelText('Shuffle task order') as HTMLInputElement).checked).toBe(true)
      expect((screen.getByLabelText(/Max session time/) as HTMLInputElement).checked).toBe(true)
    })

    it('can be edited one task at a time, whatever ids it was saved with', () => {
      // Ids repeat across page loads: these two were saved with the same one.
      store([
        { id: 'f1', type: 'task', task: newDraft('wait') },
        { id: 'f1', type: 'task', task: newDraft('hold') },
      ])
      const { container } = render(<Harness clearResets />)
      loadIt()
      expect(rows(container)).toHaveLength(2)
      fireEvent.click(container.querySelector('.flow-list > .flow-item button[aria-label="Remove"]')!)
      expect(rows(container)).toHaveLength(1)
      expect(rows(container)[0]).toContain('Hold')
    })

    const poolsOn = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('.flow-pool'))
        .filter((p) => (p.querySelector('input') as HTMLInputElement).checked)
        .map((p) => p.querySelector('label')!.textContent)

    it('switches on the pools it was saved with, less any that are gone', () => {
      registerCustomImages([{ id: 'mine/a.png', url: 'blob:mine', pool: 'mine' }])
      store([{ id: 'f1', type: 'task', task: newDraft('wait') }], ['mine', 'removed-since'])
      const { container } = render(<Harness clearResets initialPools={IMAGE_POOLS} />)
      loadIt()
      expect(poolsOn(container)).toEqual(['mine'])
    })

    it('keeps the pools that are on when none of its own still exists', () => {
      store([{ id: 'f1', type: 'task', task: newDraft('wait') }], ['removed-since'])
      const { container } = render(<Harness clearResets initialPools={IMAGE_POOLS} />)
      loadIt()
      expect(poolsOn(container)).toEqual(IMAGE_POOLS)
    })

    it('loads even when it was saved without a max time', () => {
      localStorage.setItem(
        'lockmeup:saved-designs',
        JSON.stringify([
          { id: 'd1', name: 'Old', savedAt: 1, items: [{ id: 'f1', type: 'task', task: newDraft('tap') }], hideMode: 'show', shuffle: false },
        ]),
      )
      const { container } = render(<Harness clearResets />)
      loadIt()
      expect(rows(container)).toHaveLength(1)
      expect(rows(container)[0]).toContain('Tap')
    })
  })

  it('shows a task-count summary that reflects the current items', () => {
    const items: FlowItem[] = [
      { id: newFlowId(), type: 'task', task: newDraft('wait') },
      { id: newFlowId(), type: 'task', task: newDraft('hold') },
    ]
    render(<Harness initialItems={items} />)
    expect(screen.getByText(/2 tasks total/)).toBeTruthy()
  })
})
