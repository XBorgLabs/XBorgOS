import { assertPublicCopy } from '../../copyGuard'

// The unlock ladder: what earns each finish, background and effect the card
// can wear. One rule per look, read by the Vault, the forge, the quest log and
// the notch, so what they say can never differ from what unlocks.
//
// Two ways up. Turning up (streaks, Chomp, secrets, calls, levels) is open to
// anyone signed in, and what it earns is kept for good: a broken streak never
// takes a look away. Holding XBG earns the metals, which are there while a
// wallet is linked.

export type Look =
  | 'graphite' | 'steel' | 'violet' | 'funded' | 'gold' | 'season20' | 'signal' | 'obsidian'
  | 'mist' | 'chrome' | 'warp' | 'neural' | 'swirl' | 'eclipse' | 'plume' | 'aurora' | 'rays' | 'horizon' | 'grass'
  | 'still' | 'glitch' | 'hologram' | 'crt'

// What someone has done on the desktop.
export type Activity = { streak: number; chomp: number; secrets: number; calls: number; level: number; clicks: number }
// What their wallet says. All zero without one.
export type Holding = { holder: boolean; days: number; xbg: number; gate: number }
export type Facts = Activity & Holding
export const NO_ACTIVITY: Activity = { streak: 0, chomp: 0, secrets: 0, calls: 0, level: 1, clicks: 0 }

type Count = keyof Omit<Facts, 'holder'> | 'wallet' | 'looks'
type Rule = { how: string; tag: string; count: Count; need: number }

const START = null
const COLLECT = 12

export const LADDER: Record<Look, Rule | null> = {
  graphite: START,
  mist: START,
  neural: START,
  still: START,

  chrome: { how: 'Keep a 3 day streak', tag: 'Streak 3', count: 'streak', need: 3 },
  aurora: { how: 'Keep a 14 day streak', tag: 'Streak 14', count: 'streak', need: 14 },
  violet: { how: 'Keep a 30 day streak', tag: 'Streak 30', count: 'streak', need: 30 },
  rays: { how: 'Keep a 100 day streak', tag: 'Streak 100', count: 'streak', need: 100 },

  crt: { how: 'Score 500 in Chomp Run', tag: 'Chomp 500', count: 'chomp', need: 500 },
  warp: { how: 'Score 1,500 in Chomp Run', tag: 'Chomp 1,500', count: 'chomp', need: 1500 },

  swirl: { how: 'Find 5 desktop secrets', tag: '5 secrets', count: 'secrets', need: 5 },
  glitch: { how: 'Find all 9 desktop secrets', tag: '9 secrets', count: 'secrets', need: 9 },

  plume: { how: 'Reach level 5', tag: 'Level 5', count: 'level', need: 5 },
  signal: { how: 'Make 3 right calls', tag: '3 right calls', count: 'calls', need: 3 },

  grass: { how: 'Never stop clicking', tag: '???', count: 'clicks', need: 1 },

  steel: { how: 'Prove a wallet', tag: 'Wallet', count: 'wallet', need: 1 },
  funded: { how: 'Hold 10,000 XBG', tag: '10,000 XBG', count: 'xbg', need: 10_000 },
  hologram: { how: 'Reach gate 6 in Season 20', tag: 'Gate 6', count: 'gate', need: 6 },
  season20: { how: 'Reach gate 30 in Season 20', tag: 'Gate 30', count: 'gate', need: 30 },
  gold: { how: 'Hold for 365 days', tag: '365 days', count: 'days', need: 365 },
  eclipse: { how: 'Hold for 365 days', tag: '365 days', count: 'days', need: 365 },

  obsidian: { how: `Unlock ${COLLECT} other looks`, tag: `${COLLECT} looks`, count: 'looks', need: COLLECT },
  horizon: { how: `Unlock ${COLLECT} other looks`, tag: `${COLLECT} looks`, count: 'looks', need: COLLECT },
}

for (const r of Object.values(LADDER)) if (r) [r.how, r.tag].forEach(assertPublicCopy)

export const LOOKS = Object.keys(LADDER) as Look[]
// Every look from the easiest to come by to the rarest, the order they are shown
// in wherever they are listed.
export const RARITY: Look[] = [
  'graphite', 'mist', 'neural', 'still',
  'steel', 'chrome', 'plume', 'crt', 'signal', 'swirl', 'aurora', 'hologram',
  'warp', 'glitch', 'violet', 'funded', 'season20', 'rays', 'gold', 'eclipse',
  'obsidian', 'horizon', 'grass',
]
// Not named or shown until someone has it.
export const HIDDEN: Look[] = ['grass']
export const byRarity = (a: Look, b: Look) => RARITY.indexOf(a) - RARITY.indexOf(b)
const HELD: Count[] = ['wallet', 'xbg', 'gate', 'days']
export const earnedByHolding = (id: Look) => HELD.includes(LADDER[id]?.count ?? 'looks')

const n = (x: number) => Math.floor(x).toLocaleString('en-GB')
function said(count: Count, have: number, need: number): string {
  if (count === 'streak') return `Day ${n(have)} of ${n(need)}`
  if (count === 'chomp') return `Best ${n(have)} of ${n(need)}`
  if (count === 'level') return `Level ${n(have)} of ${n(need)}`
  if (count === 'gate') return `Gate ${n(have)} of ${n(need)}`
  if (count === 'wallet') return 'No wallet yet'
  return `${n(have)} of ${n(need)}`
}

export type Rung = { owned: boolean; how: string; tag: string; have: number; need: number; said: string }

// Where every look stands. `kept` is what was unlocked before: it only counts
// for looks earned by doing, not for the ones earned by holding.
export function climb(f: Facts, kept: readonly string[] = [], all = false): Record<Look, Rung> {
  const out = {} as Record<Look, Rung>
  let looks = 0
  // The collection rung last, once the others are counted.
  const order = [...LOOKS].sort((a, b) => Number(LADDER[a]?.count === 'looks') - Number(LADDER[b]?.count === 'looks'))
  for (const id of order) {
    const r = LADDER[id]
    if (!r) {
      out[id] = { owned: true, how: 'Every card starts with it', tag: '', have: 1, need: 1, said: '' }
      continue
    }
    const raw = r.count === 'looks' ? looks : r.count === 'wallet' ? Number(f.holder) : HELD.includes(r.count) && !f.holder ? 0 : f[r.count]
    const owned = all || raw >= r.need || (!earnedByHolding(id) && kept.includes(id))
    const have = Math.min(raw, r.need)
    if (owned && r.count !== 'looks') looks++
    out[id] = { owned, how: r.how, tag: r.tag, have, need: r.need, said: said(r.count, have, r.need) }
  }
  return out
}

// The locked look closest to being earned, by share of the way there. Ties go
// to the smaller ask, which is the order the ladder is written in.
export function nextUp(rungs: Record<Look, Rung>): Look | null {
  let best: Look | null = null
  for (const id of LOOKS) {
    const r = rungs[id]
    if (r.owned || HIDDEN.includes(id)) continue
    if (!best || r.have / r.need > rungs[best].have / rungs[best].need) best = id
  }
  return best
}

// The ladder as tracks: one activity each, its looks in the order they come.
export type Track = { id: string; name: string; looks: Look[]; go: 'today' | 'chomp' | 'explorer' | 'calls' | 'season' | 'wallet' }
export const TRACKS: { name: string; tracks: Track[] }[] = [
  {
    name: 'Turn up',
    tracks: [
      { id: 'streak', name: 'Streak', looks: ['chrome', 'aurora', 'violet', 'rays'], go: 'today' },
      { id: 'chomp', name: 'Chomp Run', looks: ['crt', 'warp'], go: 'chomp' },
      { id: 'secrets', name: 'Secrets', looks: ['swirl', 'glitch'], go: 'explorer' },
      { id: 'calls', name: 'Predictions', looks: ['signal'], go: 'calls' },
      { id: 'level', name: 'Level', looks: ['plume'], go: 'today' },
    ],
  },
  {
    name: 'Hold XBG',
    tracks: [
      { id: 'days', name: 'Days held', looks: ['steel', 'gold', 'eclipse'], go: 'wallet' },
      { id: 'season', name: 'Season 20', looks: ['hologram', 'season20'], go: 'season' },
      { id: 'xbg', name: 'XBG held', looks: ['funded'], go: 'wallet' },
    ],
  },
]
for (const g of TRACKS) [g.name, ...g.tracks.map((t) => t.name)].forEach(assertPublicCopy)
