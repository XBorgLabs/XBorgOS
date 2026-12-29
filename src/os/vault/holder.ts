import { useSyncExternalStore } from 'react'
import { assertPublicCopy } from '../../copyGuard'
import { isLit, isPlated, onLit } from '../apex/lit'
import { HIDDEN, byRarity, isRelic, NO_ACTIVITY, climb, type Activity, type Look, type Rung } from './ladder'

// The holder layer of XBorg OS: the card, its finishes and backgrounds, the
// season gates and the launch drop.
//
// SAMPLE DATA. Nothing here reads a wallet or the FanBase API yet. The hooks
// at the bottom are named and shaped after @xborglabs/fanbase-react
// (useViewer, useMembership, usePersonalizations, useEquipPersonalization,
// useBattlepassProgress, useLootboxes, useClaimLootbox) so a real build can
// swap this file for the SDK without touching the windows. Two things are not
// in the SDK today: wallet proof (the backend has /v1/user/wallet/nonce and
// /attach, the SDK has no hook) and days held, which needs an indexer.
// State lives in localStorage; Shift+R resets it.

export type FinishId = 'graphite' | 'steel' | 'violet' | 'funded' | 'gold' | 'season20' | 'signal' | 'obsidian' | 'chestplate' | 'prometheus'
export type BackgroundId = 'mist' | 'chrome' | 'warp' | 'neural' | 'swirl' | 'eclipse' | 'plume' | 'aurora' | 'rays' | 'horizon' | 'grass'
export type EffectId = 'still' | 'glitch' | 'hologram' | 'crt'
export type Provider = 'discord' | 'x' | 'google' | 'twitch'
export type StampId = 'fanbase' | 'propr' | 'trigr'

export type Finish = {
  id: FinishId
  name: string
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic'
  // The frame's material, and the colour the field lights in.
  frame: string
  stops: string[]
  lit: string
  // The top tiers' own sky, unlocked as a background any finish can wear.
  sky?: string
}

export const FINISHES: Finish[] = [
  {
    id: 'graphite',
    name: 'Graphite',
    rarity: 'Common',
    frame: 'linear-gradient(145deg, #5a5b63, #1f2025 45%, #3f4048)',
    stops: ['#5a5b63', '#1f2025', '#3f4048'],
    lit: '#a3a4ae',
  },
  {
    id: 'steel',
    name: 'Steel',
    rarity: 'Rare',
    frame: 'linear-gradient(145deg, #eef0f3, #8d939b 35%, #d8dce1 65%, #6f757d)',
    stops: ['#eef0f3', '#8d939b', '#d8dce1', '#6f757d'],
    lit: '#d6dbe1',
  },
  {
    id: 'violet',
    name: 'Violet',
    rarity: 'Epic',
    frame: 'linear-gradient(145deg, #c2b9ff, #5a4bd6 40%, #8b7cff 70%, #3d3299)',
    stops: ['#c2b9ff', '#5a4bd6', '#8b7cff', '#3d3299'],
    lit: '#9d90ff',
  },
  {
    id: 'funded',
    name: 'Funded',
    rarity: 'Epic',
    frame: 'linear-gradient(145deg, #b5dcff, #1d4f8f 45%, #5aa8ff)',
    stops: ['#b5dcff', '#1d4f8f', '#5aa8ff'],
    lit: '#7fc0ff',
  },
  {
    id: 'gold',
    name: 'Gold leaf',
    rarity: 'Legendary',
    frame: 'linear-gradient(145deg, #f6dc8c, #9c7a2a 40%, #e6bf5e 65%, #7a5c1c)',
    stops: ['#f6dc8c', '#9c7a2a', '#e6bf5e', '#7a5c1c'],
    lit: '#ecc96a',
    sky: 'Eclipse',
  },
  {
    id: 'season20',
    name: 'Jade',
    rarity: 'Epic',
    frame: 'linear-gradient(145deg, #9ff5dc, #1f6f5c 45%, #47c9a5)',
    stops: ['#9ff5dc', '#1f6f5c', '#47c9a5'],
    lit: '#6ee8c4',
  },
  {
    id: 'signal',
    name: 'Signal',
    rarity: 'Rare',
    frame: 'linear-gradient(145deg, #ffb08d, #8a2f12 45%, #ff7a45)',
    stops: ['#ffb08d', '#8a2f12', '#ff7a45'],
    lit: '#ff9468',
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    rarity: 'Mythic',
    frame: 'linear-gradient(145deg, #3a3058, #050507 40%, #8b7cff 72%, #1a1530)',
    stops: ['#3a3058', '#050507', '#8b7cff', '#1a1530'],
    lit: '#c9c2ff',
    sky: 'Event horizon',
  },
  // Worn from the wallet, never saved: see worn().
  {
    id: 'chestplate',
    name: 'Chestplate',
    rarity: 'Mythic',
    frame: 'linear-gradient(200deg, #c4bccf, #4a4354 18%, #17141d 44%, #6b6279 58%, #1d1924 72%, #8f869f)',
    stops: ['#c4bccf', '#4a4354', '#17141d', '#6b6279'],
    lit: '#ff7d8c',
    sky: 'Plates',
  },
  {
    id: 'prometheus',
    name: 'Prometheus',
    rarity: 'Mythic',
    frame: 'linear-gradient(200deg, #ffe3a8, #ff9a3c 24%, #b32c05 52%, #ff7a1f 78%, #ffd28a)',
    stops: ['#ffe3a8', '#ff9a3c', '#b32c05', '#ff7a1f'],
    lit: '#ff9a52',
    sky: 'Fire',
  },
]

export const finish = (id: FinishId) => FINISHES.find((f) => f.id === id) ?? FINISHES[0]

export type Background = { id: BackgroundId; name: string }

// What earns each finish, background and effect is in ladder.ts.
export const BACKGROUNDS: Background[] = [
  { id: 'mist', name: 'Mist' },
  { id: 'chrome', name: 'Chrome' },
  { id: 'warp', name: 'Warp' },
  { id: 'neural', name: 'Neural' },
  { id: 'swirl', name: 'Swirl' },
  { id: 'eclipse', name: 'Eclipse' },
  { id: 'plume', name: 'Plume' },
  { id: 'aurora', name: 'Aurora' },
  { id: 'rays', name: 'Rays' },
  { id: 'horizon', name: 'Event horizon' },
  { id: 'grass', name: 'Touch grass' },
]

export type Effect = { id: EffectId; name: string }

// Effects bend the whole card body, frame and all.
export const EFFECTS: Effect[] = [
  { id: 'still', name: 'Still' },
  { id: 'glitch', name: 'Glitch' },
  { id: 'hologram', name: 'Hologram' },
  { id: 'crt', name: 'CRT' },
]

export const PROVIDERS: { id: Provider; name: string }[] = [
  { id: 'discord', name: 'Discord' },
  { id: 'x', name: 'X' },
  { id: 'google', name: 'Google' },
  { id: 'twitch', name: 'Twitch' },
]

// The sample holder. Days and weeks are worked out from these dates, so the
// card keeps counting on its own.
export const SAMPLE = {
  handle: 'orbit.eth',
  number: '0418',
  wallet: '0x7a3f…91c4',
  holdingSince: '2024-03-14',
  stakedSince: '2026-02-23',
  staked: 25_000,
  lock: '12 month lock',
  calls: { right: 2, of: 3 },
  role: 'Discord OG',
}

export const SEASON = {
  name: 'Season 20',
  start: '2026-02-23',
  gates: 30,
  // One gate for every this many days held during the season.
  daysPerGate: 16,
  // What some gates hand over on the way (battlepass tiers in the SDK).
  marks: [
    { gate: 6, label: 'Hologram effect' },
    { gate: 12, label: 'Season 20 Discord role' },
    { gate: 18, label: 'Season record on the card back' },
    { gate: 24, label: 'Early seat for the Trigr launch' },
    { gate: 30, label: 'Season 20 finish' },
  ],
}

export const STAMPS: { id: StampId; name: string }[] = [
  { id: 'fanbase', name: 'FanBase' },
  { id: 'propr', name: 'Propr' },
  { id: 'trigr', name: 'Trigr' },
]

for (const x of [...FINISHES, ...BACKGROUNDS, ...EFFECTS]) assertPublicCopy(x.name)
for (const m of SEASON.marks) assertPublicCopy(m.label)

// ---------- State ----------

// What is really known about a signed in holder. `xbg` is everything on
// Arbitrum, staked included. Days are counted from the day their wallet was
// linked or their oldest open stake began, until chain history is indexed.
export type LiveFacts = { since: string; number: string; wallet: string; xbg: number | null; stake?: { amount: number; since: string; months: number } | null; level: number; shards: number }

export type HolderState = {
  card: null | {
    handle: string
    provider: Provider
    holder: boolean
    background: BackgroundId
    // Cards made before effects existed have none, which reads as Still.
    effect?: EffectId
    forgedAt: string
    // Made by someone really signed in. None of the sample holder's figures
    // are used for these cards.
    live?: LiveFacts
    // The permanent member number, from the card database.
    memberNo?: number
    // The look as it was last saved to the account ('' for never). When it
    // differs from the card, there is something to save.
    saved?: string
  }
  equipped: FinishId
  // A Prometheus or Chestplate holder who has chosen to wear something else.
  fireOff?: boolean
  plateOff?: boolean
  stamps: StampId[]
  // Whose card this is (a FanBase user id), and the cards put away for
  // everyone else who has used this browser. '' is the sample card.
  owner?: string
  shelf?: Record<string, Pick<HolderState, 'card' | 'equipped' | 'stamps'>>
  // What the quest layer has counted, and the looks it has unlocked so far.
  activity?: Activity
  kept?: string[]
  // Demo only: days added by "skip ahead" in the Season window.
  skipDays: number
}

const KEY = 'xborg-os-holder'
const START: HolderState = { card: null, equipped: 'graphite', stamps: ['fanbase'], skipDays: 0 }

function load(): HolderState {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw) {
      const saved = { ...START, ...(JSON.parse(raw) as Partial<HolderState>) }
      // A card made before the backgrounds were renamed falls back to the first.
      if (saved.card && !BACKGROUNDS.some((b) => b.id === saved.card!.background)) saved.card = { ...saved.card, background: 'mist' }
      // Likewise an effect that has since been cut.
      if (saved.card?.effect && !EFFECTS.some((e) => e.id === saved.card!.effect)) saved.card = { ...saved.card, effect: 'still' }
      return saved
    }
  } catch {
    // Storage blocked or bad JSON: start fresh.
  }
  return START
}

let state: HolderState = typeof window === 'undefined' ? START : load()
const listeners = new Set<() => void>()

function set(next: Partial<HolderState>) {
  state = { ...state, ...next }
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Not remembered, still applied.
  }
  listeners.forEach((l) => l())
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useHolderState(): HolderState {
  return useSyncExternalStore(subscribe, () => state, () => START)
}

// Holding either NFT is read from the wallet, not kept here.
onLit(() => {
  state = { ...state }
  listeners.forEach((l) => l())
})

// The finish on show. Prometheus, then the Chestplate, is worn over the holder's
// own finish while the NFT is in their wallet, so losing it brings their own card
// back.
export const worn = (s: Pick<HolderState, 'equipped' | 'fireOff' | 'plateOff'>): FinishId =>
  isLit() && !s.fireOff ? 'prometheus' : isPlated() && !s.plateOff ? 'chestplate' : s.equipped

// For the quest layer, which ticks quests off as the card changes.
export const holderSnapshot = () => state
export const subscribeHolder = subscribe

// ---------- Derived numbers ----------

const DAY = 86_400_000
const today = () => {
  const d = new Date()
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
}
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
// Day one is the first day held, so the count is inclusive.
const daysSince = (iso: string, skip: number) => Math.max(0, Math.floor((today() - utc(iso)) / DAY) + 1 + skip)

export type Standing = {
  facts: { since: string; number: string; rows: [string, string][] }
  holder: boolean
  days: number
  xbg: number
  weeks: number
  stakedWeeks: number
  gate: number
  gateProgress: number
  daysToGate: number
  looks: Record<Look, Rung>
}

// ?unlock=all opens every look, on the dev server only.
const UNLOCK_ALL = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('unlock') === 'all'

export function standing(s: HolderState): Standing {
  const holder = Boolean(s.card?.holder)
  const live = s.card?.live
  const since = live?.since ?? SAMPLE.holdingSince
  const seasonFrom = since > SEASON.start ? since : SEASON.start
  const days = holder ? daysSince(since, s.skipDays) : 0
  const weeks = Math.floor(days / 7)
  const stakedSince = live ? live.stake?.since : SAMPLE.stakedSince
  const stakedWeeks = holder && stakedSince ? Math.floor(daysSince(stakedSince, s.skipDays) / 7) : 0
  const seasonDays = holder ? daysSince(seasonFrom, s.skipDays) - 1 : 0
  const raw = seasonDays / SEASON.daysPerGate
  const gate = Math.min(SEASON.gates, Math.floor(raw))
  const gateProgress = gate >= SEASON.gates ? 1 : raw - gate
  const daysToGate = gate >= SEASON.gates ? 0 : Math.ceil((1 - gateProgress) * SEASON.daysPerGate)
  const xbg = live ? (live.xbg ?? 0) : SAMPLE.staked
  const looks = climb({ ...(s.activity ?? NO_ACTIVITY), holder, days, xbg, gate, prometheus: isLit(), chestplate: isPlated() }, s.kept, UNLOCK_ALL)
  const rows: [string, string][] = live
    ? [
        ['XBG held', live.xbg === null ? 'Not read' : fmt(live.xbg)],
        ['Staked', live.stake ? `${fmt(live.stake.amount)} for ${live.stake.months} months` : live.xbg === null ? 'Not read' : 'None yet'],
        ['Community level', String(live.level)],
        ['Shards', fmt(live.shards)],
        ['Wallet', live.wallet],
      ]
    : [
        ['Staked', `${fmt(SAMPLE.staked)} XBG`],
        ['Lock', SAMPLE.lock],
        ['Community calls', `${SAMPLE.calls.right} of ${SAMPLE.calls.of} right`],
        ['Discord', SAMPLE.role],
        ['Wallet', SAMPLE.wallet],
      ]
  return { facts: { since, number: s.card?.memberNo ? String(s.card.memberNo).padStart(4, '0') : (live?.number ?? (holder ? SAMPLE.number : '0000')), rows }, holder, days, xbg: holder ? xbg : 0, weeks, stakedWeeks, gate, gateProgress, daysToGate, looks }
}

// The quest layer reports here whenever its counts move.
export function reportActivity(activity: Activity, kept: string[]) {
  if (JSON.stringify([activity, kept]) !== JSON.stringify([state.activity, state.kept])) set({ activity, kept })
}

// A look's name and what kind of thing it is, for the notch and the Vault.
export function lookInfo(id: Look): { name: string; kind: 'Finish' | 'Background' | 'Effect'; label: string } {
  const f = FINISHES.find((x) => x.id === id)
  if (f) return { name: f.name, kind: 'Finish', label: `${f.name} finish` }
  const b = BACKGROUNDS.find((x) => x.id === id)
  if (b) return { name: b.name, kind: 'Background', label: `${b.name} background` }
  const e = EFFECTS.find((x) => x.id === id) ?? EFFECTS[0]
  return { name: e.name, kind: 'Effect', label: `${e.name} effect` }
}

// ---------- Actions ----------

export function forgeCard(input: { handle: string; provider: Provider; holder: boolean; background: BackgroundId; live?: LiveFacts }) {
  const now = new Date().toISOString().slice(0, 10)
  // A replayed forge keeps the effect the holder had chosen.
  const card = { ...input, effect: state.card?.effect, forgedAt: now, memberNo: state.card?.memberNo, saved: state.card?.saved ?? '' }
  // Holders start on Violet when they own it, else the best they do own.
  const st = standing({ ...state, card })
  const best: FinishId = (['violet', 'gold', 'funded', 'steel'] as FinishId[]).find((id) => st.looks[id].owned) ?? 'graphite'
  set({ card, equipped: input.holder ? best : 'graphite' })
}

// Swaps the card on the desk for another person's, so signing out never leaves
// someone's card behind and signing back in brings it back as it was.
function swapTo(owner: string) {
  const from = state.owner ?? ''
  if (from === owner) return
  const shelf = { ...state.shelf, [from]: { card: state.card, equipped: state.equipped, stamps: state.stamps } }
  const kept = shelf[owner] ?? { card: null, equipped: START.equipped, stamps: START.stamps }
  delete shelf[owner]
  set({ ...kept, owner, shelf, skipDays: 0 })
}

// The card as the database keeps it.
export type SavedCard = { handle: string; finish: FinishId; background: BackgroundId; effect: EffectId; memberNo: number; madeOn: string }
export const holderNow = () => state
// The name on someone's card is their name across the site; until there is a
// card, the one their account came with.
export function useMyName(account: string): string {
  return useHolderState().card?.handle || account
}

const rare = <T extends { id: Look }>(all: T[]) => [...all].sort((a, b) => byRarity(a.id, b.id))

export const cardFingerprint = (s: Pick<HolderState, 'card' | 'equipped'>) => (s.card ? [s.card.handle, s.equipped, s.card.background, s.card.effect ?? 'still'].join('|') : '')

// A save went through: `print` is the look that was sent.
export function cardSaved(print: string, row: SavedCard) {
  if (state.card) set({ card: { ...state.card, saved: print, memberNo: row.memberNo, forgedAt: row.madeOn } })
}

// Signed in: their card, from their account when it is there, brought up to
// date from their linked wallet. A look changed here but not saved yet wins.
export function attachAccount(userId: string, handle: string, held: LiveFacts | null, row?: SavedCard | null) {
  // A real card made before cards had owners belongs to whoever is signed in.
  if (!state.owner && state.card?.live) set({ owner: userId })
  // So does one made on a first visit, unless they have a card already.
  else if (!state.owner && state.card && !state.card.holder && !row && !state.shelf?.[userId]?.card) set({ owner: userId })
  swapTo(userId)
  const unsaved = state.card?.saved !== undefined && state.card.saved !== cardFingerprint(state)
  if (row) {
    const kept = { memberNo: row.memberNo, forgedAt: row.madeOn }
    if (unsaved && state.card) set({ card: { ...state.card, ...kept } })
    else {
      const look = { handle: row.handle, background: row.background, effect: row.effect }
      const card = { provider: 'google' as Provider, holder: false, ...state.card, ...look, ...kept }
      set({ card: { ...card, saved: cardFingerprint({ card, equipped: row.finish }) }, equipped: row.finish })
    }
  }
  const card = state.card
  if (!card) return
  const live = held ? { ...held, number: card.live?.number ?? held.number } : undefined
  set({ card: { ...card, handle: card.handle || handle, holder: Boolean(live), live } })
}
export const detachAccount = () => swapTo('')

export function equip(id: FinishId) {
  if (!standing(state).looks[id].owned) return
  if (id === 'prometheus') set({ fireOff: false })
  else if (id === 'chestplate') set({ plateOff: false, fireOff: isLit() })
  else set({ equipped: id, fireOff: isLit(), plateOff: isPlated() })
}

export function chooseBackground(id: BackgroundId) {
  // The fire and the plates are the glass, so another background takes them off.
  if (state.card && standing(state).looks[id].owned) set({ card: { ...state.card, background: id }, fireOff: isLit(), plateOff: isPlated() })
}

export function chooseEffect(id: EffectId) {
  if (state.card && standing(state).looks[id].owned) set({ card: { ...state.card, effect: id } })
}

// Puts on whatever kind of look it is. Nothing happens if it is not theirs.
export function wear(id: Look) {
  const { kind } = lookInfo(id)
  if (kind === 'Finish') equip(id as FinishId)
  else if (kind === 'Background') chooseBackground(id as BackgroundId)
  else chooseEffect(id as EffectId)
}

export function claimStamp(id: StampId) {
  if (!state.stamps.includes(id)) set({ stamps: [...state.stamps, id] })
}

export function skipAhead(days: number) {
  set({ skipDays: state.skipDays + days })
}

export function resetHolder() {
  set({ ...START, owner: state.owner, shelf: state.shelf })
}

// ---------- SDK shaped hooks ----------
// Same names as @xborglabs/fanbase-react, same { data } shape as its
// react-query hooks. Swap the bodies for the SDK calls in a real build.

export function useViewer() {
  const s = useHolderState()
  return { data: s.card ? { username: s.card.handle, provider: s.card.provider } : null, isLoading: false }
}

export function useMembership() {
  const s = useHolderState()
  const st = standing(s)
  return { data: s.card ? { tier: { name: finish(worn(s)).name }, standing: st } : null, isLoading: false }
}

export function usePersonalizations() {
  const s = useHolderState()
  const st = standing(s)
  return {
    data: {
      finishes: rare(FINISHES).map((f) => ({ ...f, ...st.looks[f.id], equipped: worn(s) === f.id })),
      backgrounds: rare(BACKGROUNDS).filter((b) => !HIDDEN.includes(b.id) || st.looks[b.id].owned).map((b) => ({ ...b, ...st.looks[b.id], equipped: !isRelic(worn(s)) && s.card?.background === b.id })),
      effects: rare(EFFECTS).map((e) => ({ ...e, ...st.looks[e.id], equipped: (s.card?.effect ?? 'still') === e.id })),
    },
    isLoading: false,
  }
}

export function useEquipPersonalization() {
  return { mutate: equip }
}

export function useBattlepassProgress() {
  const s = useHolderState()
  const st = standing(s)
  return { data: { season: SEASON, gate: st.gate, progress: st.gateProgress, daysToGate: st.daysToGate, active: st.holder }, isLoading: false }
}

export function useLootboxes() {
  const s = useHolderState()
  const st = standing(s)
  // One item at 10,000 bps: the outcome is known before it opens. No chance.
  const eligibility = [
    { label: 'Holder card made', ok: Boolean(s.card) },
    { label: 'Wallet proven', ok: st.holder },
    { label: 'Holding when Propr launched', ok: st.holder && st.days > 0 },
  ]
  return {
    data: {
      id: 'propr-launch',
      name: 'Propr launch drop',
      item: 'Propr launch stamp',
      eligibility,
      eligible: eligibility.every((e) => e.ok),
      claimed: s.stamps.includes('propr'),
    },
    isLoading: false,
  }
}

export function useClaimLootbox() {
  return { mutate: () => claimStamp('propr') }
}

export const fmt = (n: number) => n.toLocaleString('en-GB')
export const fmtDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(iso))
