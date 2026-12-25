import { cardFingerprint, cardSaved, holderNow, subscribeHolder, type SavedCard } from '../vault/holder'
import { ApiError, hasSession, site } from './client'

// Keeps the card on the account: /api/card, our own small database keyed to
// the FanBase user. The copy in this browser is what the page shows, so a
// database that is down never takes a card away; a change that could not be
// saved goes up on the next change or the next visit.

type Answer = { card: SavedCard | null }

// undefined: could not be read. null: this person has no card yet.
export async function loadCard(): Promise<SavedCard | null | undefined> {
  try {
    const r = await site<Answer>('/api/card')
    return r && typeof r === 'object' && 'card' in r ? r.card : undefined
  } catch {
    return undefined
  }
}

let timer = 0
let saving = false
async function save() {
  if (saving) return
  const { owner, card, equipped } = holderNow()
  if (!owner || !card || !hasSession()) return
  const print = cardFingerprint({ card, equipped })
  if (print === card.saved) return
  saving = true
  let again = false
  try {
    const r = await site<Answer>('/api/card', { method: 'PUT', body: { handle: card.handle, finish: equipped, background: card.background, effect: card.effect ?? 'still' } })
    if (r?.card && holderNow().owner === owner) {
      cardSaved(print, r.card)
      again = true
    }
  } catch (e) {
    if (!(e instanceof ApiError)) console.warn('The card was not saved yet.')
  } finally {
    saving = false
  }
  // Something changed while that was on its way.
  if (again) saveSoon()
}
export function saveSoon() {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => void save(), 700)
}

let watching = false
export function keepCardSaved() {
  if (watching) return
  watching = true
  subscribeHolder(saveSoon)
}
