import { assertPublicCopy } from '../../copyGuard'

// What a level is worth: a bigger share of the monthly XBG season, and a few
// things from the studio. DRAFT: the boosts and perks here are examples to
// agree on, not a promise. Nothing pays out from them until the earn programme
// checks the level itself.

// Only names the season until the live one has loaded (see stake/earn.ts).
export const LIVE_SEASON = { number: 22, pool: 1_000_000 }

export type Perk = { level: number; boost?: number; name: string; note: string }
export const PERKS: Perk[] = [
  { level: 2, boost: 2, name: '+2% season share', note: 'On top of your pledge' },
  { level: 5, boost: 5, name: '+5% season share', note: 'And the Plume background' },
  { level: 8, name: 'Propr challenge discount', note: 'One code each season' },
  { level: 10, boost: 10, name: '+10% season share', note: 'On top of your pledge' },
  { level: 15, name: 'Early access to launches', note: 'In before the public' },
  { level: 20, boost: 20, name: '+20% season share', note: 'The most a level adds' },
]
for (const p of PERKS) [p.name, p.note].forEach(assertPublicCopy)

export const boostAt = (level: number) => PERKS.reduce((b, p) => (p.boost && level >= p.level ? p.boost : b), 0)
export const nextPerk = (level: number) => PERKS.find((p) => level < p.level) ?? null
