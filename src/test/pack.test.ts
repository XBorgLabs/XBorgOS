import { describe, expect, it } from 'vitest'
import { HAND, PICKS, RARITIES, REWARDS, draw, plan, rank, topOf } from '../os/pack/rewards'

// The same numbers every run.
function seeded(n: number) {
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296
    return n / 4294967296
  }
}

describe('season packs', () => {
  it('has something in every tier, and odds that add up', () => {
    expect(RARITIES.reduce((n, r) => n + r.odds, 0)).toBe(100)
    for (const r of RARITIES) expect(REWARDS.filter((x) => x.rarity === r.id).length).toBeGreaterThanOrEqual(HAND)
    expect(new Set(REWARDS.map((r) => r.id)).size).toBe(REWARDS.length)
  })

  it('draws three different things, rarest last', () => {
    const random = seeded(7)
    for (let i = 0; i < 4000; i++) {
      const hand = draw(null, random)
      expect(hand).toHaveLength(HAND)
      expect(new Set(hand.map((r) => r.kind)).size).toBe(HAND)
      expect(hand.map((r) => rank(r.rarity))).toEqual(hand.map((r) => rank(r.rarity)).sort())
    }
  })

  it('keeps to the odds it shows', () => {
    const random = seeded(22)
    const n = 40000
    const seen: Record<string, number> = {}
    for (let i = 0; i < n; i++) for (const r of draw(null, random)) seen[r.rarity] = (seen[r.rarity] ?? 0) + 1
    for (const r of RARITIES) expect(Math.abs((seen[r.id] / (n * HAND)) * 100 - r.odds)).toBeLessThan(0.6)
  })

  it('lets the demo set the best card, and nothing above it', () => {
    const random = seeded(3)
    for (const r of RARITIES) for (let i = 0; i < 300; i++) expect(topOf(draw(r.id, random))).toBe(r.id)
  })

  it('lets a holder keep one, a Chestplate two, and a Prometheus all of them', () => {
    expect(PICKS).toEqual({ holder: 1, chestplate: 2, prometheus: HAND })
  })

  it('turns the cards one at a time, and only then asks', () => {
    for (const r of RARITIES) {
      const { turns, choose } = plan(draw(r.id, seeded(5)))
      turns.forEach((t, i) => i && expect(t.from).toBeGreaterThan(turns[i - 1].from + turns[i - 1].length / 2))
      expect(choose).toBeGreaterThan(turns[HAND - 1].from + turns[HAND - 1].length)
    }
  })
})
