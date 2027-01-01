import { assertPublicCopy } from '../../copyGuard'

// What a season pack can hold, and how three of them are drawn.
//
// SAMPLES. Nothing here is agreed or given out. Before it is real, the draw has
// to happen on a server and the odds have to be the ones we publish.

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

// Lowest first. `odds` is the chance of each card, out of 100. `glow` is the
// light the tier gives off: the card's, and the whole pack's when it is the best
// thing inside.
export const RARITIES: { id: Rarity; name: string; odds: number; glow: string }[] = [
  { id: 'common', name: 'Common', odds: 62, glow: '#d9d5ee' },
  { id: 'rare', name: 'Rare', odds: 27, glow: '#3d9dff' },
  { id: 'epic', name: 'Epic', odds: 9, glow: '#b04dff' },
  { id: 'legendary', name: 'Legendary', odds: 2, glow: '#ffae1f' },
]
export const rank = (r: Rarity) => RARITIES.findIndex((x) => x.id === r)
export const tier = (r: Rarity) => RARITIES[rank(r)]

// `kind` is what it is, so a pack never holds two of the same thing. `note` says
// what it does, `after` what happens once it is yours.
export type Kind = 'xp' | 'double' | 'boost' | 'streak' | 'cursor' | 'propr' | 'finish' | 'backdrop' | 'pack' | 'card' | 'pet'
export type Reward = { id: string; kind: Kind; rarity: Rarity; name: string; note: string; after: string; amount?: number }

const LEVEL = 'It goes straight to your level.'
const NEXT = 'It starts with the next season.'
const WEAR = 'Find it in your Vault.'

export const REWARDS: Reward[] = [
  { id: 'xp100', kind: 'xp', rarity: 'common', amount: 100, name: '100 XP', note: 'Straight to your level', after: LEVEL },
  { id: 'xp250', kind: 'xp', rarity: 'common', amount: 250, name: '250 XP', note: 'Straight to your level', after: LEVEL },
  { id: 'boost1', kind: 'boost', rarity: 'common', amount: 1, name: '1% season boost', note: 'Added to your next season share', after: NEXT },
  { id: 'streak', kind: 'streak', rarity: 'common', name: 'Streak save', note: 'Miss a day, keep your streak', after: 'It is used the next time you miss a day.' },

  { id: 'xp1000', kind: 'xp', rarity: 'rare', amount: 1000, name: '1,000 XP', note: 'Straight to your level', after: LEVEL },
  { id: 'boost2', kind: 'boost', rarity: 'rare', amount: 2, name: '2% season boost', note: 'Added to your next season share', after: NEXT },
  { id: 'double', kind: 'double', rarity: 'rare', name: 'Double XP', note: 'On everything, for a week', after: 'Start it whenever you like.' },
  { id: 'cursor', kind: 'cursor', rarity: 'rare', name: 'Chrome cursor', note: 'Only comes in packs', after: WEAR },

  { id: 'boost5', kind: 'boost', rarity: 'epic', amount: 5, name: '5% season boost', note: 'Added to your next season share', after: NEXT },
  { id: 'propr', kind: 'propr', rarity: 'epic', name: 'Free Propr challenge', note: 'Trade a funded account', after: 'Start it on Propr when you are ready.' },
  { id: 'finish', kind: 'finish', rarity: 'epic', name: 'Liquid metal', note: 'A card finish, only in packs', after: WEAR },
  { id: 'backdrop', kind: 'backdrop', rarity: 'epic', name: 'Deep field', note: 'A card background, only in packs', after: WEAR },
  { id: 'pack', kind: 'pack', rarity: 'epic', name: 'Second pack', note: 'Open two next season', after: NEXT },

  { id: 'card', kind: 'card', rarity: 'legendary', name: 'Chomp 001', note: 'A real trading card, stored for you', after: 'We keep it safe until you want it in your hands.' },
  { id: 'pet', kind: 'pet', rarity: 'legendary', name: 'Desktop Chomp', note: 'He moves in and never leaves', after: 'He is unpacking. Keep your cursor close.' },
  { id: 'boost10', kind: 'boost', rarity: 'legendary', amount: 10, name: '10% season boost', note: 'Added to your next season share', after: NEXT },
]

for (const r of REWARDS) for (const s of [r.name, r.note, r.after]) assertPublicCopy(s)

export const HAND = 3

// Three different rewards, rarest last, so the best one turns over at the end.
// `best` is for the demo: the rarest card in the pack is then exactly that tier.
export function draw(best: Rarity | null = null, random: () => number = Math.random): Reward[] {
  const hand: Reward[] = []
  const tiers = best ? RARITIES.slice(0, rank(best) + 1) : RARITIES
  const all = tiers.reduce((n, t) => n + t.odds, 0)
  const roll = () => {
    let at = random() * all
    return tiers.find((t) => (at -= t.odds) < 0) ?? tiers[0]
  }
  while (hand.length < HAND) {
    const want = best && !hand.length ? best : roll().id
    const left = REWARDS.filter((r) => r.rarity === want && !hand.some((h) => h.kind === r.kind))
    if (left.length) hand.push(left[Math.min(left.length - 1, Math.floor(random() * left.length))])
  }
  return hand.sort((a, b) => rank(a.rarity) - rank(b.rarity))
}

// The hand is in order, so the last card sets the colour of the whole opening.
export const topOf = (hand: Reward[]) => hand[hand.length - 1].rarity

// How many you keep. A Prometheus keeps all three, and wins over a Chestplate.
export type Who = 'holder' | 'chestplate' | 'prometheus'
export const PICKS: Record<Who, number> = { holder: 1, chestplate: 2, prometheus: HAND }

// ---------- The timeline ----------

export type Turn = { from: number; length: number; size: 0 | 1 | 2 }

// When each card turns, in seconds after the pack opens, and when you can
// choose. Epic and Legendary get a breath before them and room after. The scene
// and the sound both read this, so they cannot drift apart.
export function plan(hand: Reward[]) {
  let t = 1.55
  const turns = hand.map((r): Turn => {
    const size = Math.max(0, rank(r.rarity) - 1) as Turn['size']
    const from = t + [0, 0.25, 0.5][size]
    t = from + [0.5, 1.2, 2][size]
    return { from, length: [0.75, 0.9, 1.05][size], size }
  })
  const last = turns[turns.length - 1]
  return { turns, choose: last.from + last.length + [0.3, 0.6, 1][last.size] }
}

// Once you have chosen: the rest leave, yours come to the middle, and a clear
// case shuts on each.
export const KEEP = { gather: 0.85, close: 0.65, shut: 1.2, done: 1.75 }
