import { readBotTag } from './bots'
import { decodeAny, encodeAny, type SharedConfig } from './shareConfig'
import {
  fillDefaults,
  normalizeFlow,
  type FlowItem,
  type HideMode,
  type MaxTotalDraft,
} from './tasks'

/**
 * The design the user is working on, kept in localStorage so that it is still
 * there after a reload and after a session has been run. This is the flow
 * builder's state and nothing else: a lock never reads it.
 *
 * It is stored in the share-code encoding. A loaded assignment can hide its
 * tasks from the person doing them, and plain JSON would leave them readable.
 */
export interface CurrentDesign {
  items: FlowItem[]
  hideMode: HideMode
  shuffle: boolean
  /** The image pools switched on. */
  pools: string[]
  /**
   * Every pool there was when this was saved. A pool that isn't in here has
   * turned up since, which tells it apart from one the user switched off.
   * Null when the saved design doesn't say.
   */
  knownPools: string[] | null
  maxTotal: MaxTotalDraft
  /** The assignment loaded from a share code or made by a bot, if one is. */
  loaded: SharedConfig | null
  /**
   * The user's own design, set aside while a bot's session is loaded in its
   * place, and put back when that session is cleared or locked. Absent on
   * designs saved before the bots, and whenever no bot's session is loaded.
   */
  own?: OwnDesign | null
}

/** The part of a design that a bot's session takes the place of. */
export interface OwnDesign {
  items: FlowItem[]
  hideMode: HideMode
  shuffle: boolean
}

const KEY = 'lockmeup:current-design'

export const DEFAULT_MAX_TOTAL: MaxTotalDraft = {
  enabled: false,
  random: false,
  minAmount: 1,
  maxAmount: 1,
  unit: 'hours',
}

const HIDE_MODES: HideMode[] = ['show', 'hide-random', 'hide-all']
const hideModeOf = (v: unknown): HideMode => (HIDE_MODES.includes(v as HideMode) ? (v as HideMode) : 'show')

const strings = (v: unknown): string[] | null =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null

/**
 * The saved design, or null when there is none that can be read. Whatever is
 * read is made safe to edit by `normalizeFlow`, because a design that broke
 * the builder would break it again on every load.
 */
export function loadCurrentDesign(): CurrentDesign | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const saved = decodeAny(raw) as Record<string, unknown> | null
    if (!saved || saved.v !== 1 || !Array.isArray(saved.items)) return null

    let loaded: SharedConfig | null = null
    const config = saved.loaded as Record<string, unknown> | null | undefined
    if (config && config.v === 1 && typeof config.name === 'string' && Array.isArray(config.items)) {
      const bot = readBotTag(config.bot)
      loaded = {
        v: 1,
        name: config.name,
        hideConfig: config.hideConfig === true,
        items: normalizeFlow(config.items),
        hideMode: hideModeOf(config.hideMode),
        shuffle: config.shuffle === true,
        ...(strings(config.pools) ? { pools: strings(config.pools)! } : {}),
        ...(bot ? { bot } : {}),
      }
    }

    // Only a bot's session sets a design aside, so without one there is none to keep.
    let own: OwnDesign | null = null
    const aside = saved.own as Record<string, unknown> | null | undefined
    if (loaded?.bot && aside && Array.isArray(aside.items)) {
      own = {
        items: normalizeFlow(aside.items),
        hideMode: hideModeOf(aside.hideMode),
        shuffle: aside.shuffle === true,
      }
    }

    return {
      // With an assignment loaded, the builder's flow is the assignment's.
      items: loaded ? loaded.items : normalizeFlow(saved.items),
      hideMode: hideModeOf(saved.hideMode),
      shuffle: saved.shuffle === true,
      pools: strings(saved.pools) ?? [],
      knownPools: strings(saved.knownPools),
      maxTotal: fillDefaults(DEFAULT_MAX_TOTAL, saved.maxTotal) as MaxTotalDraft,
      loaded,
      ...(own ? { own } : {}),
    }
  } catch {
    return null // unreadable, or storage is unavailable: start from the default
  }
}

/** Saves the design. Storage can be full or blocked; then it just isn't kept. */
export function saveCurrentDesign(design: CurrentDesign): void {
  try {
    localStorage.setItem(KEY, encodeAny({ v: 1, ...design }))
  } catch {
    // Nothing to do — see above.
  }
}

/**
 * The pools to switch on once the pools that exist are known: the saved choice
 * without those that are gone, plus any that have turned up since it was saved.
 * `known` is null when nothing says which pools were there before; then none
 * counts as new. At least one pool is always on.
 */
export function reconcilePools(selected: string[], known: string[] | null, all: string[]): string[] {
  const kept = selected.filter((p) => all.includes(p))
  const fresh = known ? all.filter((p) => !known.includes(p) && !kept.includes(p)) : []
  const next = kept.length + fresh.length > 0 ? [...kept, ...fresh] : all.slice()
  const same = next.length === selected.length && next.every((p, i) => p === selected[i])
  return same ? selected : next
}
