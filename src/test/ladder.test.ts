import { afterEach, describe, expect, it } from 'vitest'
import { setLit, setPlated } from '../os/apex/lit'
import { HIDDEN, RARITY, LOOKS, NO_ACTIVITY, TRACKS, climb, nextUp, type Facts } from '../os/vault/ladder'
import { BACKGROUNDS, EFFECTS, FINISHES, worn } from '../os/vault/holder'
import { attachProgress, chompBest, chompScore, openQuesting, progressNow } from '../os/vault/quests'
// @ts-expect-error plain JavaScript, run by Vercel
import { clean, join } from '../../api/_progress.js'

const nobody: Facts = { ...NO_ACTIVITY, holder: false, days: 0, xbg: 0, gate: 0 }
const owned = (f: Partial<Facts>, kept: string[] = []) => {
  const r = climb({ ...nobody, ...f }, kept)
  return LOOKS.filter((id) => r[id].owned)
}

describe('the unlock ladder', () => {
  it('covers every look, each on one track', () => {
    expect([...LOOKS].sort()).toEqual([...FINISHES, ...BACKGROUNDS, ...EFFECTS].map((x) => x.id).sort())
    const onTracks = TRACKS.flatMap((g) => g.tracks.flatMap((t) => t.looks))
    const starters = owned({})
    expect([...onTracks, ...starters, 'obsidian', 'horizon', 'chestplate', 'prometheus', ...HIDDEN].sort()).toEqual([...LOOKS].sort())
  })
  it('starts everyone with four', () => expect(owned({})).toEqual(['graphite', 'mist', 'neural', 'still']))
  it('unlocks at the number and not before', () => {
    expect(owned({ streak: 13 })).not.toContain('aurora')
    expect(owned({ streak: 14 })).toContain('aurora')
    expect(owned({ chomp: 1500 })).toEqual(expect.arrayContaining(['crt', 'warp']))
  })
  it('keeps what was earned by doing when a streak breaks, and not what needs a wallet', () => {
    expect(owned({ streak: 1 }, ['violet', 'gold'])).toContain('violet')
    expect(owned({ streak: 1 }, ['violet', 'gold'])).not.toContain('gold')
  })
  it('ignores holding without a wallet', () => expect(owned({ xbg: 50_000, days: 900, gate: 30 })).toEqual(owned({})))
  it('needs both ways up for Obsidian', () => {
    const doing = { streak: 100, chomp: 1500, secrets: 9, calls: 3, level: 5 }
    expect(owned(doing)).not.toContain('obsidian')
    expect(owned({ ...doing, holder: true, xbg: 10_000 })).toEqual(expect.arrayContaining(['obsidian', 'horizon']))
  })
  it('points at the closest look', () => {
    const r = climb({ ...nobody, streak: 9 })
    expect(r.aurora.said).toBe('Day 9 of 14')
    expect(nextUp(climb({ ...nobody, streak: 2 }))).toBe('chrome')
  })
})

describe('Prometheus', () => {
  it('opens only with the NFT, and goes with it', () => {
    const all = { streak: 100, chomp: 1500, secrets: 9, calls: 3, level: 20, clicks: 1, holder: true, xbg: 1e6, days: 900 }
    expect(owned(all, ['prometheus'])).not.toContain('prometheus')
    expect(owned({ prometheus: true })).toContain('prometheus')
  })
  it('is not a step towards another look, nor offered as the next one', () => {
    const near = { streak: 100, chomp: 1500, secrets: 9, calls: 3, level: 5 }
    expect(climb({ ...nobody, ...near, prometheus: true }).obsidian.have).toBe(climb({ ...nobody, ...near }).obsidian.have)
    const r = climb(nobody)
    expect(nextUp(Object.fromEntries(LOOKS.map((id) => [id, { ...r[id], owned: !['chestplate', 'prometheus', 'grass'].includes(id) }])) as ReturnType<typeof climb>)).toBeNull()
  })
})

describe('Chestplate', () => {
  afterEach(() => {
    setLit(false)
    setPlated(false)
  })
  it('opens only with its own NFT', () => {
    expect(owned({ chestplate: true })).toContain('chestplate')
    expect(owned({ chestplate: true })).not.toContain('prometheus')
    expect(owned({ prometheus: true }, ['chestplate'])).not.toContain('chestplate')
    expect(climb({ ...nobody, chestplate: true }).obsidian.have).toBe(climb(nobody).obsidian.have)
  })
  it('is worn over their own finish, under a Prometheus, and goes with the NFT', () => {
    const s = { equipped: 'gold' as const }
    expect(worn(s)).toBe('gold')
    setPlated(true)
    expect(worn(s)).toBe('chestplate')
    expect(worn({ ...s, plateOff: true })).toBe('gold')
    setLit(true)
    expect(worn(s)).toBe('prometheus')
    expect(worn({ ...s, fireOff: true })).toBe('chestplate')
    expect(worn({ ...s, fireOff: true, plateOff: true })).toBe('gold')
    setLit(false)
    setPlated(false)
    expect(worn({ ...s, fireOff: true })).toBe('gold')
  })
})

describe('saved progress', () => {
  const now = Date.parse('2026-12-25T12:00:00Z')
  it('only ever adds', () => {
    const a = { visits: ['2026-12-20'], done: { ask: '2026-12-20' }, best: 900, looks: ['crt'], bank: 50 }
    const j = join(a, { visits: ['2026-12-25'], done: { ask: '2026-12-25', flip: '2026-12-25' }, best: 40, bank: 10 }, now)
    expect(j).toMatchObject({ visits: ['2026-12-20', '2026-12-25'], done: { ask: '2026-12-20', flip: '2026-12-25' }, best: 900, looks: ['crt'], bank: 50 })
  })
  it('does not let a streak be written in afterwards', () => {
    const past = Array.from({ length: 24 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
    expect(join(null, { visits: past, shielded: past }, now)).toMatchObject({ visits: ['2026-12-22', '2026-12-23', '2026-12-24'] })
  })
  it('drops what it does not know', () => {
    const c = clean({ best: 1e9, visits: ['x', 4], done: { '<b>': '2026-12-25' }, wallet: '0x1', past: [{ date: 1 }] })
    expect(c).toMatchObject({ best: 99_999, visits: [], done: {}, past: [] })
    expect(c).not.toHaveProperty('wallet')
  })
  it('starts an account at nothing, brings a signed out best run along once, and keeps people apart', () => {
    chompScore(620)
    attachProgress('a', null)
    openQuesting(true)
    expect(progressNow().state).toMatchObject({ best: 620, bank: 0 })
    expect(progressNow().state.visits).toHaveLength(1)
    expect(progressNow().state.looks).toContain('crt')
    openQuesting(false)
    expect(chompBest()).toBe(0)
    attachProgress('b', null)
    openQuesting(true)
    expect(chompBest()).toBe(0)
    expect(progressNow().state.looks).toEqual([])
    openQuesting(false)
  })
})

describe('rarity', () => {
  it('places every look once', () => {
    expect(new Set(RARITY).size).toBe(RARITY.length)
    expect(LOOKS.filter((id) => !RARITY.includes(id))).toEqual([])
  })
})

describe('touch grass', () => {
  it('comes only from clicking to the end, and is never pointed at', () => {
    expect(climb(nobody).grass.owned).toBe(false)
    expect(climb({ ...nobody, clicks: 1 }).grass.owned).toBe(true)
    const rest = LOOKS.filter((id) => id !== 'grass')
    expect(nextUp(Object.fromEntries(LOOKS.map((id) => [id, { ...climb(nobody)[id], owned: rest.includes(id) }])) as ReturnType<typeof climb>)).toBeNull()
  })
})
