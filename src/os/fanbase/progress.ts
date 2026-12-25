import { progressNow, subscribeProgress, type SavedProgress } from '../vault/quests'
import { hasSession, site } from './client'

// Keeps streaks, quests, the best Chomp Run and unlocks on the account:
// /api/progress, the same small database as the card. The copy in this browser
// is what the page shows, so a database that is down never costs a streak; it
// goes up on the next change or the next visit.

// undefined: could not be read. null: nothing saved yet.
export async function loadProgress(): Promise<SavedProgress | null | undefined> {
  try {
    const r = await site<{ progress: SavedProgress | null }>('/api/progress')
    return r && typeof r === 'object' && 'progress' in r ? r.progress : undefined
  } catch {
    return undefined
  }
}

let timer = 0
let saving = false
let sent = ''
async function save() {
  if (saving) return
  const { owner, state } = progressNow()
  if (!owner || !hasSession()) return
  const print = owner + JSON.stringify(state)
  if (print === sent) return
  saving = true
  let ok = false
  try {
    await site('/api/progress', { method: 'PUT', body: state })
    sent = print
    ok = true
  } catch {
    // Kept in this browser until the next try.
  } finally {
    saving = false
  }
  // Something changed while that was on its way.
  if (ok) saveProgressSoon()
}
export function saveProgressSoon() {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void save(), 1200)
}

let watching = false
export function keepProgressSaved() {
  if (watching) return
  watching = true
  subscribeProgress(saveProgressSoon)
}
