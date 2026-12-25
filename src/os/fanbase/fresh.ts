import { useSyncExternalStore } from 'react'
import type { LiveQuest } from './account'

// Which community quests this browser has not been shown yet. The first visit
// only takes note of what is there: everything being "new" would mean nothing.

const KEY = 'xborg-os-quests-seen'
let seen: Set<string> | null = null
let fresh: LiveQuest[] = []
const listeners = new Set<() => void>()

function remember(ids: Iterable<string>) {
  seen = new Set(ids)
  try {
    window.localStorage.setItem(KEY, JSON.stringify([...seen]))
  } catch {
    // Not remembered: the nudge may come back on the next visit.
  }
}
function put(next: LiveQuest[]) {
  fresh = next
  listeners.forEach((l) => l())
}

// `known` null: a first visit.
export function newQuests(quests: LiveQuest[], known: Set<string> | null) {
  return known ? quests.filter((q) => !q.done && !known.has(q.id)) : []
}

export function noteQuests(quests: LiveQuest[]) {
  if (!seen) {
    try {
      const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as unknown
      if (Array.isArray(raw)) seen = new Set(raw as string[])
    } catch {
      // Unreadable: start again.
    }
  }
  // ?nudge=1 shows it with a quest that is already there, to look at it.
  const show = new URLSearchParams(window.location.search).get('nudge') === '1' && !fresh.length ? quests.filter((q) => !q.done).slice(0, 1) : []
  const found = show.length ? show : newQuests(quests, seen)
  if (!seen) remember(quests.map((q) => q.id))
  if (found.map((q) => q.id).join() !== fresh.map((q) => q.id).join()) put(found)
}

// Opened the notch or the quests: they have been shown.
export function markQuestsSeen() {
  if (!fresh.length) return
  remember([...(seen ?? []), ...fresh.map((q) => q.id)])
  put([])
}

export function useNewQuests() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => fresh,
    () => fresh,
  )
}
