import { useMemo, useSyncExternalStore } from 'react'
import { assertPublicCopy } from '../../copyGuard'
// @ts-expect-error plain JavaScript, shared with api/progress.js
import { join } from '../../../api/_progress.js'
import { NO_ACTIVITY, climb, LOOKS, type Activity, type Look } from './ladder'
import { SEASON, holderSnapshot, lookInfo, reportActivity, standing, subscribeHolder, type HolderState, type Standing } from './holder'

// The quest layer of XBorg OS: the daily streak that fills the notch, the
// three dailies, the daily prediction, the quest log's chapters, the secrets
// hidden in the desktop, and the contribution graph they all light up. A
// holder is a contributor: every visit, daily, call and quest is one square
// more in the graph.
//
// What you do on this desktop is real: opening a window, asking the search a
// question, finding a secret. Signed in, it all belongs to the account and is
// saved there (fanbase/progress.ts), starting from nothing. The year of history
// is SAMPLE DATA, and only shows with ?sample=1 on the dev server. In the SDK this is useQuests and useQuestStreak (quest templates with
// a client event as the trigger), useMembership for XP and level, and
// usePersonalizations for the badges. Predictions are the basic.prediction
// template: the pick is the quest's typed submit, useQuestResults gives the
// split, and the community admin resolves it. State lives in localStorage;
// Shift+R resets it with the holder demo.

export type QuestGo = 'vault' | 'forge' | 'ask' | 'season' | 'mission' | 'prefs' | 'docs' | 'drop' | 'propr' | 'fanbase' | 'trigr' | 'chomp'
export type ChapterId = 'today' | 'calls' | 'first' | 'chomp' | 'studio' | 'holding' | 'explorer' | 'season'

type Ctx = { h: HolderState; st: Standing; seen: Set<string>; streak: number; best: number }

export type Quest = {
  id: string
  chapter: ChapterId
  name: string
  note: string
  reward: string
  xp: number
  // Done once one of these events is seen, or once the check passes.
  on?: string[]
  check?: (c: Ctx) => boolean
  // How far along, for quests that fill on their own.
  progress?: (c: Ctx) => string
  // Explorer secrets show only their hint until found.
  secret?: boolean
  // The look finishing it unlocks: the notch then announces that instead.
  look?: Look
  // Not open yet, and why.
  locked?: string
  go?: QuestGo
}

export const CHAPTERS: { id: ChapterId; name: string; blurb: string }[] = [
  { id: 'today', name: 'Today', blurb: 'Every visit counts as a contribution and keeps the streak. These three add more, and change every day.' },
  { id: 'calls', name: 'Predictions', blurb: 'One call a day, and a few that run until launch. Three right calls unlock the Signal finish. A wrong one costs nothing.' },
  { id: 'first', name: 'First steps', blurb: 'Set up once, then it runs on its own.' },
  { id: 'chomp', name: 'Chomp Run', blurb: 'Your best run counts, however many it takes. The file is on the desktop.' },
  { id: 'studio', name: 'The studio', blurb: 'Look in on what XBorg builds. Each launch presses its stamp onto your card.' },
  { id: 'holding', name: 'Holding', blurb: 'Fills from days held and staked. Nothing to press.' },
  { id: 'explorer', name: 'Explorer', blurb: 'Secrets hidden in the desktop. Five unlock the Swirl background, all nine the Glitch effect.' },
  { id: 'season', name: 'Season 20', blurb: `Thirty gates over the season, one for every ${SEASON.daysPerGate} days held.` },
]

const n = (x: number) => x.toLocaleString('en-GB')
const held = (c: Ctx, days: number) => c.st.holder && c.st.days >= days
const heldNote = (days: number) => (c: Ctx) => (c.st.holder ? `${n(Math.min(c.st.days, days))} of ${n(days)} days` : 'Counts once a wallet is proven')

// Streak days that earn something. Day 7 hands over a shield, which covers
// one missed day on its own, so a busy week never breaks the run.
export const MILESTONES: { day: number; reward: string; line: string; look?: Look }[] = [
  { day: 3, reward: 'Chrome background', line: 'Day 3 unlocks the Chrome background', look: 'chrome' },
  { day: 7, reward: 'Shield', line: 'Day 7 earns a shield for a missed day' },
  { day: 14, reward: 'Aurora background', line: 'Day 14 unlocks the Aurora background', look: 'aurora' },
  { day: 30, reward: 'Violet finish', line: 'Day 30 unlocks the Violet finish', look: 'violet' },
  { day: 100, reward: 'Rays background', line: 'Day 100 unlocks the Rays background', look: 'rays' },
]

export const QUESTS: Quest[] = [
  ...MILESTONES.map<Quest>((m) => ({
    id: `streak-${m.day}`,
    chapter: 'today',
    name: `${m.day} day streak`,
    note: m.day === 7 ? 'A shield covers one missed day' : 'Visit on any device',
    reward: m.reward,
    look: m.look,
    xp: m.day * 5,
    check: (c) => c.streak >= m.day,
    progress: (c) => `Day ${Math.min(c.streak, m.day)} of ${m.day}`,
  })),

  { id: 'forge', chapter: 'first', name: 'Forge your card', note: 'Your handle, cut into a card', reward: '+100 XP', xp: 100, check: (c) => Boolean(c.h.card), go: 'forge' },
  { id: 'wallet', chapter: 'first', name: 'Prove a wallet', note: 'One signature, no transaction', reward: 'Steel finish', look: 'steel', xp: 100, check: (c) => Boolean(c.h.card?.holder), go: 'forge' },
  { id: 'vault', chapter: 'first', name: 'Open the Vault', note: 'Where the card lives', reward: '+20 XP', xp: 20, on: ['open:vault'], go: 'vault' },
  { id: 'ask', chapter: 'first', name: 'Ask the desktop a question', note: 'The search in the dock answers', reward: '+20 XP', xp: 20, on: ['ask'], go: 'ask' },

  { id: 'chomp-500', chapter: 'chomp', name: 'Score 500', note: '', reward: 'CRT effect', look: 'crt', xp: 50, check: (c) => c.best >= 500, progress: (c) => `Best ${n(c.best)}`, go: 'chomp' },
  { id: 'chomp-1500', chapter: 'chomp', name: 'Score 1,500', note: '', reward: 'Warp background', look: 'warp', xp: 100, check: (c) => c.best >= 1500, progress: (c) => `Best ${n(c.best)}`, go: 'chomp' },

  { id: 'see-fanbase', chapter: 'studio', name: 'Look in on FanBase', note: 'Open its window', reward: '+20 XP', xp: 20, on: ['open:fanbase'], go: 'fanbase' },
  { id: 'see-propr', chapter: 'studio', name: 'Look in on Propr', note: 'Open its window', reward: '+20 XP', xp: 20, on: ['open:propr'], go: 'propr' },
  { id: 'see-trigr', chapter: 'studio', name: 'Look in on Trigr', note: 'Open its window', reward: '+20 XP', xp: 20, on: ['open:trigr'], go: 'trigr' },
  { id: 'see-clients', chapter: 'studio', name: 'Read the client list', note: 'The Clients folder', reward: '+20 XP', xp: 20, on: ['open:docs'], go: 'docs' },
  { id: 'stamp-propr', chapter: 'studio', name: 'Claim the Propr launch drop', note: 'For holders on launch day', reward: 'Propr stamp', xp: 50, check: (c) => c.h.stamps.includes('propr'), go: 'drop' },
  { id: 'stamp-trigr', chapter: 'studio', name: 'Claim the Trigr launch drop', note: 'Opens when Trigr launches', reward: 'Trigr stamp', xp: 50, check: (c) => c.h.stamps.includes('trigr'), locked: 'At launch' },

  { id: 'held-1', chapter: 'holding', name: 'First day held', note: 'The count starts', reward: '+50 XP', xp: 50, check: (c) => held(c, 1), progress: heldNote(1) },
  { id: 'held-100', chapter: 'holding', name: '100 days held', note: '', reward: '+100 XP', xp: 100, check: (c) => held(c, 100), progress: heldNote(100) },
  { id: 'staked-26', chapter: 'holding', name: '26 weeks staked', note: '', reward: '+150 XP', xp: 150, check: (c) => c.st.holder && c.st.stakedWeeks >= 26, progress: (c) => (c.st.holder ? `${Math.min(c.st.stakedWeeks, 26)} of 26 weeks` : 'Counts once a wallet is proven') },
  { id: 'held-365', chapter: 'holding', name: 'A year held', note: '', reward: 'Gold leaf finish', look: 'gold', xp: 200, check: (c) => held(c, 365), progress: heldNote(365) },
  { id: 'held-700', chapter: 'holding', name: '100 weeks held', note: '', reward: '+250 XP', xp: 250, check: (c) => held(c, 700), progress: heldNote(700) },
  { id: 'held-1000', chapter: 'holding', name: '1,000 days held', note: '', reward: '+400 XP', xp: 400, check: (c) => held(c, 1000), progress: heldNote(1000) },
  { id: 'held-1500', chapter: 'holding', name: '1,500 days held', note: '', reward: '+500 XP', xp: 500, check: (c) => held(c, 1500), progress: heldNote(1500) },

  { id: 'konami', chapter: 'explorer', name: 'Up, up, down, down', note: 'A very old code', reward: '+50 XP', xp: 50, on: ['konami'], secret: true },
  { id: 'hidden', chapter: 'explorer', name: 'Hidden files', note: 'Some files start with a dot', reward: '+50 XP', xp: 50, on: ['hidden', 'open:secret'], secret: true },
  { id: 'context', chapter: 'explorer', name: 'Right click', note: 'The desktop has a menu of its own', reward: '+30 XP', xp: 30, on: ['context'], secret: true },
  { id: 'mission', chapter: 'explorer', name: 'Everything at once', note: 'See every window together', reward: '+30 XP', xp: 30, on: ['mission'], secret: true },
  { id: 'wallpaper', chapter: 'explorer', name: 'New view', note: 'The desktop can change its clothes', reward: '+30 XP', xp: 30, on: ['wallpaper'], secret: true },
  { id: 'flip', chapter: 'explorer', name: 'The other side', note: 'Cards have two faces', reward: '+30 XP', xp: 30, on: ['flip'], secret: true },
  { id: 'swipe', chapter: 'explorer', name: 'Swiped away', note: 'Notifications can be flicked', reward: '+30 XP', xp: 30, on: ['swipe'], secret: true },
  { id: 'chomp', chapter: 'explorer', name: 'Run, Chomp, run', note: 'One desktop file is a game', reward: '+50 XP', xp: 50, on: ['chomp:100'], secret: true },
  { id: 'night', chapter: 'explorer', name: 'Night owl', note: 'Some visit after midnight', reward: '+50 XP', xp: 50, on: ['night'], secret: true },
]

// The dailies: three a day from this pool, the same three for everyone on
// that date. Each is one thing to do on the desktop, never a chore list.
type Daily = { id: string; name: string; xp: number; on: string[]; go: QuestGo }
const PRODUCTS = [
  { id: 'propr', name: 'Propr' },
  { id: 'fanbase', name: 'FanBase' },
  { id: 'trigr', name: 'Trigr' },
] as const
function dailyPool(dayIndex: number): Daily[] {
  const p = PRODUCTS[dayIndex % PRODUCTS.length]
  return [
    { id: 'd-ask', name: 'Ask the desktop one question', xp: 30, on: ['ask'], go: 'ask' },
    { id: 'd-product', name: `Look in on ${p.name}`, xp: 20, on: [`open:${p.id}`], go: p.id },
    { id: 'd-season', name: 'Check your Season 20 gate', xp: 20, on: ['open:season'], go: 'season' },
    { id: 'd-flip', name: 'Turn your card over', xp: 20, on: ['flip'], go: 'vault' },
    { id: 'd-vault', name: 'Open the Vault', xp: 20, on: ['open:vault'], go: 'vault' },
    { id: 'd-mission', name: 'Open Mission Control', xp: 20, on: ['mission'], go: 'mission' },
    { id: 'd-clients', name: 'Browse the client list', xp: 20, on: ['open:docs'], go: 'docs' },
  ]
}

// ---------- Predictions ----------
// One call a day, the same question for everyone, answered by what the whole
// desktop does that day, so FanBase can settle it on its own. Picks can change
// until the call closes in the evening; the result lands after midnight. A
// right call earns XP and a wrong one costs nothing: there is nothing to stake.
// Long calls stay open until the thing they ask about happens.

export type CallDef = { id: string; q: string; past: string; options: { id: string; label: string }[]; xp: number; long?: boolean }
const yesNo = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
]
const DAILY_CALLS: CallDef[] = [
  { id: 'c-product', q: 'Which product window gets opened most today?', past: 'Most opened product', options: PRODUCTS.map((p) => ({ id: p.id, label: p.name })), xp: 40 },
  { id: 'c-streaks', q: 'Will more than half of holders keep their streak today?', past: 'Half of holders kept their streak', options: yesNo, xp: 40 },
  {
    id: 'c-finish',
    q: 'Which finish will holders wear most today?',
    past: 'Most worn finish',
    options: [
      { id: 'violet', label: 'Violet' },
      { id: 'gold', label: 'Gold leaf' },
      { id: 'obsidian', label: 'Obsidian' },
    ],
    xp: 40,
  },
  { id: 'c-secrets', q: 'Will anyone find all nine secrets today?', past: 'Someone found all nine secrets', options: yesNo, xp: 40 },
  {
    id: 'c-hour',
    q: 'When is the desktop busiest today?',
    past: 'Busiest time of day',
    options: [
      { id: 'morning', label: 'Morning' },
      { id: 'afternoon', label: 'Afternoon' },
      { id: 'evening', label: 'Evening' },
    ],
    xp: 40,
  },
]
export const LONG_CALLS: CallDef[] = [
  {
    id: 'c-ships',
    q: 'Which ships first?',
    past: 'Shipped first',
    options: [
      { id: 'trigr', label: 'Trigr' },
      { id: 'stealth', label: 'The Stealth product' },
    ],
    xp: 100,
    long: true,
  },
]
// Daily calls close at this hour, local time.
export const CALL_CLOSES = 20

for (const c of [...DAILY_CALLS, ...LONG_CALLS]) [c.q, c.past, ...c.options.map((o) => o.label)].forEach(assertPublicCopy)

for (const c of CHAPTERS) [c.name, c.blurb].forEach(assertPublicCopy)
for (const q of QUESTS) [q.name, q.note, q.reward, q.locked ?? ''].forEach(assertPublicCopy)
for (const m of MILESTONES) [m.reward, m.line].forEach(assertPublicCopy)
for (const d of dailyPool(0).concat(dailyPool(1), dailyPool(2))) assertPublicCopy(d.name)

// ---------- Dates ----------
// The streak runs on the visitor's own calendar, so local dates throughout.

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, k: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + k)
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const dayIndex = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000)
const between = (a: string, b: string) => dayIndex(parse(b)) - dayIndex(parse(a))

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

export function callFor(date: Date): CallDef {
  return DAILY_CALLS[hash(`${iso(date)}:call`) % DAILY_CALLS.length]
}

// SAMPLE: until FanBase settles a call, the answer and the split come from
// the date, the same for everyone.
function answerOf(date: string, c: CallDef) {
  return c.options[hash(`${date}:${c.id}:answer`) % c.options.length].id
}
export function splitOf(key: string, c: CallDef) {
  const w = c.options.map((o) => 20 + (hash(`${key}:${o.id}:split`) % 60))
  const sum = w.reduce((a, b) => a + b, 0)
  const pct = w.map((x) => Math.round((x / sum) * 100))
  pct[0] += 100 - pct.reduce((a, b) => a + b, 0)
  return pct
}

export function dailiesFor(date: Date): Daily[] {
  const pool = dailyPool(dayIndex(date))
  const key = iso(date)
  return pool
    .map((d) => ({ d, k: hash(`${key}:${d.id}`) }))
    .sort((a, b) => a.k - b.k)
    .slice(0, 3)
    .map((x) => x.d)
}

// ---------- State ----------

type Past = { date: string; id: string; pick: string; answer: string }

type QuestState = {
  v: 1
  // Every event seen on this desktop, once.
  seen: string[]
  // Quest id to the local date it was done.
  done: Record<string, string>
  daily: { date: string; done: string[] }
  visits: string[]
  shielded: string[]
  shields: number
  // XP from dailies, right calls and days before the first visit.
  bank: number
  // Open picks: '<date>:<call>' for a daily call, 'long:<call>' for a long one.
  calls: Record<string, string>
  // Settled calls, newest first.
  past: Past[]
  // Contributions per local date past the visit itself: dailies, quests,
  // secrets and calls. A visit counts one on its own.
  log: Record<string, number>
  // Best Chomp Run score, and every look unlocked so far.
  best?: number
  looks?: Look[]
}

const KEY = 'xborg-os-quests'

// SAMPLE: a year of contributions before the streak, ending two days before
// `first` so a missed day separates it from the run. It reads like a person:
// sparse a year ago and busier lately, swelling and easing over the months,
// quieter at weekends, with the odd week away. The same for everyone on a
// given date.
function sampleHistory(first: string) {
  const end = addDays(parse(first), -2)
  const span = 53 * 7
  const u = (k: string) => (hash(k) % 1000) / 1000
  const visits: string[] = []
  const log: Record<string, number> = {}
  for (let k = span; k >= 0; k--) {
    const d = addDays(end, -k)
    const key = iso(d)
    const wk = Math.floor(dayIndex(d) / 7)
    const t = (wk % 4) / 4
    const swell = u(`${Math.floor(wk / 4)}:swell`) * (1 - t) + u(`${Math.floor(wk / 4) + 1}:swell`) * t
    const ramp = 0.22 + 0.6 * (1 - k / span)
    const w = u(`${wk}:away`) < 0.07 ? 0.04 : Math.min(1, ramp * (0.5 + 0.8 * swell))
    const weekend = d.getDay() === 0 || d.getDay() === 6
    if (u(`${key}:visit`) >= w * (weekend ? 0.5 : 1)) continue
    visits.push(key)
    const extra = Math.floor(u(`${key}:n`) * (1 + 5.5 * w))
    if (extra) log[key] = extra
  }
  return { visits, log }
}

const bump = (log: Record<string, number>, day: string, k: number) => (k ? { ...log, [day]: (log[day] ?? 0) + k } : log)

// SAMPLE: ten days held before today and yesterday covered by a shield, so a
// first visit lands on day 12, with a year of contributions before that run.
// Three calls already settled (two right) and yesterday's still waiting, so
// the first visit settles one and the record has something in it.
function seed(): QuestState {
  const today = new Date()
  const run = Array.from({ length: 10 }, (_, i) => iso(addDays(today, -11 + i)))
  const history = sampleHistory(run[0])
  const visits = [...history.visits, ...run]
  const log = { ...history.log }
  for (const d of run) log[d] = 1 + (hash(`${d}:run`) % 4)
  const y = addDays(today, -1)
  const yc = callFor(y)
  const past = [2, 3, 4].map((k) => {
    const d = addDays(today, -k)
    const c = callFor(d)
    const answer = answerOf(iso(d), c)
    const pick = k === 3 ? c.options.find((o) => o.id !== answer)!.id : answer
    return { date: iso(d), id: c.id, pick, answer }
  })
  return {
    v: 1,
    seen: [],
    done: {},
    daily: { date: iso(today), done: [] },
    visits,
    shielded: [iso(y)],
    shields: 0,
    bank: 560,
    calls: { [`${iso(y)}:${yc.id}`]: answerOf(iso(y), yc), 'long:c-ships': 'trigr' },
    past,
    log,
  }
}

// True when this desktop has never been visited: the first visit then ticks
// off the sample history quietly instead of announcing it.
let fresh = false

// Whose progress this is: a FanBase user id, or '' for nobody.
let owner = ''
const keyOf = (id: string) => (id ? `${KEY}:${id}` : KEY)
const SAMPLED = import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('sample') === '1'
const nothing = (): QuestState => ({ v: 1, seen: [], done: {}, daily: { date: iso(new Date()), done: [] }, visits: [], shielded: [], shields: 0, bank: 0, calls: {}, past: [], log: {}, looks: [], best: 0 })

function load(): QuestState {
  try {
    const raw = window.localStorage.getItem(keyOf(owner))
    if (raw) {
      let saved = JSON.parse(raw) as QuestState
      if (saved.v === 1) {
        // Saved before predictions: give it the sample record.
        if (!saved.calls) saved = { ...saved, calls: seed().calls, past: seed().past }
        // Saved before the contribution graph: give it the sample year.
        if (!saved.log) {
          const first = saved.visits.reduce((a, b) => (a < b ? a : b), iso(new Date()))
          const h = sampleHistory(first)
          saved = { ...saved, visits: [...h.visits, ...saved.visits], log: h.log }
        }
        return saved
      }
    }
  } catch {
    // Storage blocked or bad JSON: start fresh.
  }
  fresh = true
  return owner ? nothing() : seed()
}

let state: QuestState = typeof window === 'undefined' ? seed() : load()
const listeners = new Set<() => void>()

function set(next: QuestState) {
  state = next
  report()
  try {
    window.localStorage.setItem(keyOf(owner), JSON.stringify(state))
  } catch {
    // Not remembered, still applied.
  }
  listeners.forEach((l) => l())
}

// Nobody signed in has earned nothing: the sample history unlocks no looks.
function report() {
  if (owner) reportActivity(activityOf(state), state.looks ?? [])
  else reportActivity(NO_ACTIVITY, [])
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

// ---------- Moments ----------
// What the notch says out loud: a quest done, a secret found, the streak kept
// on the first visit of the day, a new level.

export type Moment = { id: number; kind: 'done' | 'unlock' | 'secret' | 'streak' | 'level' | 'called' | 'missed'; title: string; detail: string; xp: number }
let moments: Moment[] = []
let momentId = 0
const momentListeners = new Set<() => void>()
function announce(m: Omit<Moment, 'id'>) {
  moments = [...moments, { ...m, id: ++momentId }]
  momentListeners.forEach((l) => l())
}
// Questing is for people who are signed in. Closed, nothing below is recorded
// and no moment is announced; the account opens and closes it.
let questing = false
export function openQuesting(on: boolean) {
  if (on === questing) return
  questing = on
  if (on) visit()
  else {
    if (owner) swap('')
    moments = []
    momentListeners.forEach((l) => l())
  }
}
function swap(id: string) {
  owner = id
  todaySeen = new Set()
  state = load()
  report()
  listeners.forEach((l) => l())
}

// Signed in: their progress, this browser's copy joined with the account's.
// Called before questing opens, and again whenever the account is read.
export type SavedProgress = QuestState
export function attachProgress(id: string, row?: SavedProgress | null) {
  if (owner !== id) swap(id)
  let next = state
  if (SAMPLED && fresh) next = seed()
  if (row) {
    next = join(row, next) as QuestState
    fresh = false
  }
  // A best run from before signing in comes along, once.
  const run = looseBest()
  if (run) {
    next = { ...next, best: Math.max(run, next.best ?? 0) }
    keepLooseBest(0)
  }
  if (next !== state) set(next)
}
export const progressNow = () => ({ owner: SAMPLED ? '' : owner, state })
export const subscribeProgress = subscribe

// The best Chomp Run of someone not signed in stays in this browser.
const BEST_KEY = 'xborg-os-chomp'
function looseBest(): number {
  try {
    return Math.max(0, Number(window.localStorage.getItem(BEST_KEY)) || 0)
  } catch {
    return 0
  }
}
function keepLooseBest(score: number) {
  try {
    window.localStorage.setItem(BEST_KEY, String(score))
  } catch {
    // Storage blocked: not remembered.
  }
}
export const chompBest = () => (owner ? (state.best ?? 0) : looseBest())

export function takeMoments(ids: number[]) {
  moments = moments.filter((m) => !ids.includes(m.id))
  momentListeners.forEach((l) => l())
}
export function useMoments() {
  return useSyncExternalStore(
    (l) => {
      momentListeners.add(l)
      return () => momentListeners.delete(l)
    },
    () => moments,
    () => moments,
  )
}

// ---------- Derived ----------

export function streakOf(s: QuestState, today = new Date()) {
  const have = new Set([...s.visits, ...s.shielded])
  let k = 0
  while (have.has(iso(addDays(today, -k)))) k++
  return k
}

const levelNeed = (lv: number) => 100 + 50 * (lv - 1)
export function levelOf(xp: number) {
  let lv = 1
  let left = xp
  while (left >= levelNeed(lv)) {
    left -= levelNeed(lv)
    lv++
  }
  return { level: lv, into: left, need: levelNeed(lv), xp }
}

function xpOf(s: QuestState) {
  return s.bank + QUESTS.reduce((sum, q) => sum + (s.done[q.id] ? q.xp : 0), 0)
}

function ctxOf(s: QuestState, h: HolderState): Ctx {
  return { h, st: standing(h), seen: new Set(s.seen), streak: streakOf(s), best: s.best ?? 0 }
}

// What the unlock ladder counts.
function activityOf(s: QuestState): Activity {
  return {
    streak: streakOf(s),
    chomp: s.best ?? 0,
    secrets: QUESTS.filter((q) => q.secret && s.done[q.id]).length,
    calls: s.past.filter((p) => p.pick === p.answer).length,
    level: levelOf(xpOf(s)).level,
  }
}

// Adds any look the state has now earned, and says so unless quiet.
function unlock(s: QuestState, h: HolderState, quiet: boolean): { next: QuestState; won: Look[] } {
  const st = standing(h)
  const had = s.looks ?? []
  const rungs = climb({ ...activityOf(s), holder: st.holder, days: st.days, gate: st.gate, xbg: st.xbg }, had)
  const won = LOOKS.filter((id) => rungs[id].tag && rungs[id].owned && !had.includes(id))
  if (!won.length) return { next: s, won }
  if (!quiet) {
    const names = won.map((id) => lookInfo(id))
    announce({
      kind: 'unlock',
      title: names.length === 1 ? `${names[0].name} unlocked` : `${names.length} looks unlocked`,
      detail: names.length === 1 ? `New ${names[0].kind.toLowerCase()} for your card` : names.map((x) => x.name).join(', '),
      xp: 0,
    })
  }
  return { next: { ...s, looks: [...had, ...won] }, won }
}

// Ticks off whatever is newly true, banks the XP and, unless quiet, says so.
function evaluate(s: QuestState, h: HolderState, quiet: boolean): QuestState {
  const today = iso(new Date())
  const c = ctxOf(s, h)
  let daily = s.daily.date === today ? s.daily : { date: today, done: [] }
  const done = { ...s.done }
  let bank = s.bank
  const won: { name: string; xp: number; secret: boolean; daily: boolean; counts: boolean; look?: Look }[] = []

  for (const q of QUESTS) {
    if (done[q.id] || q.locked) continue
    const hit = q.on?.some((e) => c.seen.has(e)) || q.check?.(c)
    if (!hit) continue
    done[q.id] = today
    // Something done is a contribution; days held and streak milestones fill on their own.
    won.push({ name: q.name, xp: q.xp, secret: Boolean(q.secret), daily: false, counts: q.chapter !== 'holding' && !q.id.startsWith('streak-'), look: q.look })
  }
  for (const d of dailiesFor(new Date())) {
    if (daily.done.includes(d.id) || !d.on.some((e) => todaySeen.has(e))) continue
    daily = { ...daily, done: [...daily.done, d.id] }
    bank += d.xp
    won.push({ name: d.name, xp: d.xp, secret: false, daily: true, counts: true })
  }
  if (!won.length && daily === s.daily) return unlock(s, h, quiet).next

  // A quiet pass ticks off what was already true before this visit: not today's work.
  const next = { ...s, done, daily, bank, log: quiet ? s.log : bump(s.log, today, won.filter((w) => w.counts).length) }
  if (!quiet && won.length) {
    const before = levelOf(xpOf(s)).level
    const after = levelOf(xpOf(next)).level
    const secrets = won.filter((w) => w.secret)
    const found = QUESTS.filter((q) => q.secret && done[q.id]).length
    const total = QUESTS.filter((q) => q.secret).length
    for (const w of secrets) announce({ kind: 'secret', title: 'Secret found', detail: `${w.name}. Explorer ${found} of ${total}`, xp: w.xp })
    // One action can finish a log quest and a daily at once: say it once,
    // by the log quest's name, with today's count underneath.
    // A quest that unlocks a look is announced as the look, below.
    const rest = won.filter((w) => !w.secret && !w.look)
    const logged = rest.filter((w) => !w.daily)
    const dailies = rest.filter((w) => w.daily)
    if (rest.length) {
      const title = logged.length === 1 ? logged[0].name : logged.length === 0 && dailies.length === 1 ? dailies[0].name : `${logged.length} quests done`
      const detail = dailies.length ? `Today ${daily.done.length} of 3 done` : logged.length > 1 ? logged.map((w) => w.name).join(', ') : 'Quest done'
      announce({ kind: 'done', title, detail, xp: rest.reduce((a, w) => a + w.xp, 0) })
    }
    if (after > before) announce({ kind: 'level', title: `Level ${after}`, detail: 'Your card shows the new level', xp: 0 })
  }
  return unlock(next, h, quiet).next
}

// Events seen today, for the dailies (the log's quests count events ever seen).
let todaySeen = new Set<string>()
let todayKey = ''
function noteToday(e: string) {
  const k = iso(new Date())
  if (k !== todayKey) {
    todayKey = k
    todaySeen = new Set()
  }
  todaySeen.add(e)
}

// Settles every daily call from a day before today, banks the XP for the
// right ones and says how each went.
function settle(s: QuestState): QuestState {
  const today = iso(new Date())
  const due = Object.keys(s.calls).filter((k) => !k.startsWith('long:') && k.slice(0, 10) < today)
  if (!due.length) return s
  const calls = { ...s.calls }
  let bank = s.bank
  const past = [...s.past]
  const before = levelOf(xpOf(s)).level
  for (const key of due.sort()) {
    const date = key.slice(0, 10)
    const c = DAILY_CALLS.find((d) => d.id === key.slice(11))
    const pick = calls[key]
    delete calls[key]
    if (!c) continue
    const answer = answerOf(date, c)
    const right = pick === answer
    if (right) bank += c.xp
    past.unshift({ date, id: c.id, pick, answer })
    const label = c.options.find((o) => o.id === answer)?.label ?? answer
    announce(
      right
        ? { kind: 'called', title: 'Called it', detail: `${c.past}: ${label}`, xp: c.xp }
        : { kind: 'missed', title: 'Not this time', detail: `${c.past}: ${label}`, xp: 0 },
    )
  }
  const next = { ...s, calls, bank, past }
  const after = levelOf(xpOf(next)).level
  if (after > before) announce({ kind: 'level', title: `Level ${after}`, detail: 'Your card shows the new level', xp: 0 })
  return next
}

// ---------- Actions ----------

// Make or change a call. Daily calls close in the evening; long ones stay open.
export function makeCall(key: string, option: string) {
  if (!questing) return
  if (!key.startsWith('long:')) {
    const now = new Date()
    if (key.slice(0, 10) !== iso(now) || now.getHours() >= CALL_CLOSES) return
  }
  if (state.calls[key] === option) return
  // The first pick counts as a contribution; changing it later does not.
  const first = !(key in state.calls)
  set({ ...state, calls: { ...state.calls, [key]: option }, log: bump(state.log, iso(new Date()), first ? 1 : 0) })
  track('call')
}

// Something happened on the desktop: 'open:vault', 'ask', 'konami' and so on.
export function track(e: string) {
  if (!questing) return
  noteToday(e)
  const base = state.seen.includes(e) ? state : { ...state, seen: [...state.seen, e] }
  const next = evaluate(base, holderSnapshot(), false)
  if (next !== state) set(next)
}

// A Chomp Run ended. Only the best run counts.
export function chompScore(score: number) {
  if (score <= chompBest()) return
  if (!questing) return keepLooseBest(score)
  set(evaluate({ ...state, best: score }, holderSnapshot(), false))
}

// The next look a streak is heading for.
function towards(streak: number) {
  const m = MILESTONES.find((x) => x.look && x.day > streak && !state.looks?.includes(x.look))
  if (!m) return 'Streak kept. Welcome back'
  const left = m.day - streak
  return `${lookInfo(m.look!).name} unlocks in ${left} ${left === 1 ? 'day' : 'days'}`
}

// The first look of the day: count the visit, spend a shield on any day
// missed since the last one, earn a shield every seventh day, and greet.
export function visit() {
  if (!questing) return
  const today = new Date()
  const key = iso(today)
  if (today.getHours() < 5) track('night')
  // A reload later the same day stays quiet, past settling any call due.
  if (state.visits.includes(key)) {
    const settled = unlock(settle(state), holderSnapshot(), false).next
    if (settled !== state) set(settled)
    return
  }
  const last = state.visits.reduce((a, b) => (a > b ? a : b), '')
  const gap = last ? between(last, key) - 1 : 0
  let { shields, shielded } = state
  let saved = 0
  if (gap > 0 && gap <= shields) {
    shielded = [...shielded, ...Array.from({ length: gap }, (_, i) => iso(addDays(parse(last), i + 1)))]
    shields -= gap
    saved = gap
  }
  let next: QuestState = { ...state, visits: [...state.visits, key], shielded, shields }
  const streak = streakOf(next, today)
  if (streak > 0 && streak % 7 === 0) next = { ...next, shields: Math.min(2, next.shields + 1) }
  next = evaluate(next, holderSnapshot(), fresh)
  fresh = false
  const coveredYesterday = next.shielded.includes(iso(addDays(today, -1)))
  announce({
    kind: 'streak',
    title: `Day ${streak}`,
    detail: saved || coveredYesterday ? 'Streak kept. A shield covered the gap' : towards(streak),
    xp: 0,
  })
  set(unlock(settle(next), holderSnapshot(), false).next)
}

export function resetQuests() {
  todaySeen = new Set()
  moments = []
  momentListeners.forEach((l) => l())
  set(owner ? nothing() : seed())
  fresh = true
  visit()
}

// The card changing (forged, wallet proven, a stamp pressed) can finish
// quests on its own. The first pass at load is quiet: those were done before.
if (typeof window !== 'undefined') {
  const first = evaluate(state, holderSnapshot(), true)
  // Always set, so the ladder has the counts from the first paint.
  set(first)
  subscribeHolder(() => {
    if (!questing) return
    const next = evaluate(state, holderSnapshot(), false)
    if (next !== state) set(next)
  })
}

// ---------- SDK shaped hook ----------

// One square of the contribution graph. The level sets how lit it is: a visit
// alone is 1, a visit and two things done is 2, a full day is 3 or 4.
export type ContribDay = { date: string; count: number; level: 0 | 1 | 2 | 3 | 4; shield: boolean; ahead: boolean; today: boolean; said: string }
const SAID = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
const levelFor = (n: number): ContribDay['level'] => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4)
const contributions = (n: number) => `${n.toLocaleString('en-GB')} ${n === 1 ? 'contribution' : 'contributions'}`
// Weeks the graph keeps: a year, and the week in progress.
const GRAPH_WEEKS = 53

export function useQuestBoard() {
  const s = useSyncExternalStore(subscribe, () => state, () => state)
  const h = useSyncExternalStore(subscribeHolder, holderSnapshot, holderSnapshot)
  return useMemo(() => {
    const now = new Date()
    const today = iso(now)
    const c = ctxOf(s, h)
    const streak = c.streak
    const dailyDone = s.daily.date === today ? s.daily.done : []
    const dailies = dailiesFor(now).map((d) => ({ ...d, done: dailyDone.includes(d.id) }))
    // The contribution graph: a column a week, Monday at the top, ending
    // with this week.
    const monday = addDays(now, -((now.getDay() + 6) % 7))
    const start = addDays(monday, -(GRAPH_WEEKS - 1) * 7)
    const visits = new Set(s.visits)
    const shielded = new Set(s.shielded)
    const days: ContribDay[] = Array.from({ length: GRAPH_WEEKS * 7 }, (_, i) => {
      const d = addDays(start, i)
      const date = iso(d)
      const ahead = date > today
      const count = ahead ? 0 : (visits.has(date) ? 1 : 0) + (s.log[date] ?? 0)
      const shield = !count && shielded.has(date)
      const on = SAID.format(d)
      const said =
        date === today
          ? `${contributions(count)} today`
          : count
            ? `${contributions(count)} on ${on}`
            : shield
              ? `${on}, covered by a shield`
              : `No contributions on ${on}`
      return { date, count, level: levelFor(count), shield, ahead, today: date === today, said }
    })
    const yearAgo = iso(addDays(now, -364))
    const contrib = {
      days,
      year: days.reduce((a, d) => a + (d.date >= yearAgo ? d.count : 0), 0),
      today: days.find((d) => d.today)?.count ?? 0,
    }
    const next = MILESTONES.find((m) => m.day > streak) ?? null
    const reached = (q: Quest) => {
      const m = q.id.startsWith('streak-') ? Number(q.id.slice(7)) : 0
      return m && streak >= m ? iso(addDays(now, m - streak)) : null
    }
    const quests = QUESTS.map((q) => ({
      ...q,
      done: Boolean(s.done[q.id]),
      doneOn: s.done[q.id] ? (reached(q) ?? s.done[q.id]) : null,
      progressText: q.progress?.(c) ?? null,
    }))
    const chapters = CHAPTERS.map((ch) => {
      const list = quests.filter((q) => q.chapter === ch.id)
      const total = ch.id === 'today' ? list.length + dailies.length : list.length
      const got = list.filter((q) => q.done).length + (ch.id === 'today' ? dailies.filter((d) => d.done).length : 0)
      return { ...ch, quests: list, got, total }
    })
    // Predictions: today's call, the long ones, and the record so far.
    const shape = (key: string, def: CallDef, closed: boolean) => {
      const pct = splitOf(key, def)
      return { key, ...def, pick: s.calls[key] ?? null, closed, options: def.options.map((o, i) => ({ ...o, pct: pct[i] })) }
    }
    const call = shape(`${today}:${callFor(now).id}`, callFor(now), now.getHours() >= CALL_CLOSES)
    const longCalls = LONG_CALLS.map((d) => shape(`long:${d.id}`, d, false))
    const settled = s.past.flatMap((p) => {
      const def = DAILY_CALLS.find((d) => d.id === p.id)
      if (!def) return []
      const label = (id: string) => def.options.find((o) => o.id === id)?.label ?? id
      return [{ ...p, past: def.past, pickLabel: label(p.pick), answerLabel: label(p.answer), right: p.pick === p.answer, xp: def.xp }]
    })
    const record = { right: settled.filter((p) => p.right).length, total: settled.length, settled }
    for (const ch of chapters) if (ch.id === 'calls') Object.assign(ch, { got: record.right, total: record.total })

    const level = levelOf(xpOf(s))
    return { streak, shields: s.shields, contrib, dailies, next, chapters, level, st: c.st, call, longCalls, record }
  }, [s, h])
}
