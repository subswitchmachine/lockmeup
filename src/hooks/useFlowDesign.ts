import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import {
  DEFAULT_MAX_TOTAL,
  loadCurrentDesign,
  reconcilePools,
  saveCurrentDesign,
} from '../lib/currentDesign'
import { getPoolsSnapshot, IMAGE_POOLS } from '../lib/puzzleImages'
import type { SharedConfig } from '../lib/shareConfig'
import {
  newDraft,
  newFlowId,
  normalizeFlow,
  type FlowItem,
  type HideMode,
  type MaxTotalDraft,
} from '../lib/tasks'
import { useImagePools } from './useImagePools'

export interface FlowDesign {
  items: FlowItem[]
  setItems: Dispatch<SetStateAction<FlowItem[]>>
  hideMode: HideMode
  setHideMode: Dispatch<SetStateAction<HideMode>>
  shuffle: boolean
  setShuffle: Dispatch<SetStateAction<boolean>>
  pools: string[]
  setPools: Dispatch<SetStateAction<string[]>>
  maxTotal: MaxTotalDraft
  setMaxTotal: Dispatch<SetStateAction<MaxTotalDraft>>
  /** Non-null when the flow was loaded from a share code. */
  loadedConfig: SharedConfig | null
  loadConfig: (config: SharedConfig) => void
  /** Drops a loaded assignment and goes back to an empty design. */
  clearConfig: () => void
  /** Call once the user's own images are registered: settles which pools are on. */
  syncPools: () => void
}

const startingFlow = (): FlowItem[] => [{ id: newFlowId(), type: 'task', task: newDraft('jigsaw') }]

/**
 * The flow builder's state: the tasks, the options and any loaded assignment.
 * It starts from the design saved in localStorage, if there is one, and saves
 * every change, so a design is still there after a reload and after a session.
 *
 * `ready` is whether the user's own images have been registered. Nothing is
 * saved before that: until then nobody knows which pools exist, and saving
 * would record the user's own pools as gone.
 */
export function useFlowDesign(ready: boolean): FlowDesign {
  const [saved] = useState(loadCurrentDesign)
  const [items, setItems] = useState<FlowItem[]>(() => saved?.items ?? startingFlow())
  const [hideMode, setHideMode] = useState<HideMode>(saved?.hideMode ?? 'show')
  const [shuffle, setShuffle] = useState(saved?.shuffle ?? false)
  const [pools, setPools] = useState<string[]>(() => saved?.pools ?? IMAGE_POOLS.slice())
  const [maxTotal, setMaxTotal] = useState<MaxTotalDraft>(saved?.maxTotal ?? DEFAULT_MAX_TOTAL)
  const [loadedConfig, setLoadedConfig] = useState<SharedConfig | null>(saved?.loaded ?? null)
  const { pools: allPools } = useImagePools()

  const loadedRef = useRef(loadedConfig)
  useLayoutEffect(() => {
    loadedRef.current = loadedConfig
  }, [loadedConfig])

  const loadConfig = useCallback((config: SharedConfig) => {
    // A code can be older than the fields its tasks have today (the slot
    // machine's point goal, for one), so its drafts are brought up to date.
    const items = normalizeFlow(config.items)
    setItems(items)
    setHideMode(config.hideMode)
    setShuffle(config.shuffle)
    if (config.pools) setPools(config.pools)
    setLoadedConfig({ ...config, items })
  }, [])

  const clearConfig = useCallback(() => {
    setLoadedConfig(null)
    setItems(startingFlow())
    setHideMode('show')
    setShuffle(false)
    // Every pool, the user's own included, as on a first visit. The choice is
    // saved now, so pools left off here would stay off.
    setPools(getPoolsSnapshot().slice())
  }, [])

  const syncPools = useCallback(() => {
    // An assignment's pools are its sender's choice.
    if (loadedRef.current) return
    // With no saved design every pool counts as new, so the user's own are
    // switched on beside the bundled ones.
    setPools((prev) => reconcilePools(prev, saved ? saved.knownPools : [], getPoolsSnapshot()))
  }, [saved])

  useEffect(() => {
    if (!ready) return
    saveCurrentDesign({
      items,
      hideMode,
      shuffle,
      pools,
      knownPools: allPools,
      maxTotal,
      loaded: loadedConfig,
    })
  }, [ready, items, hideMode, shuffle, pools, allPools, maxTotal, loadedConfig])

  return {
    items,
    setItems,
    hideMode,
    setHideMode,
    shuffle,
    setShuffle,
    pools,
    setPools,
    maxTotal,
    setMaxTotal,
    loadedConfig,
    loadConfig,
    clearConfig,
    syncPools,
  }
}
