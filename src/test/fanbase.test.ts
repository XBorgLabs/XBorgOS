import { describe, expect, it, vi } from 'vitest'
import { patiently, shortHandle, toQuest } from '../os/fanbase/account'
import { ApiError, takeCallback } from '../os/fanbase/client'
import { newQuests } from '../os/fanbase/fresh'
import { attachAccount, cardFingerprint, chooseBackground, detachAccount, forgeCard, holderNow, reportActivity } from '../os/vault/holder'
import { openQuesting, track, visit } from '../os/vault/quests'
// @ts-expect-error plain JavaScript, run by Vercel
import { readLook } from '../../api/card.js'
import { readXbg } from '../os/fanbase/xbg'
import { checksum, proveWallet, siweMessage } from '../os/fanbase/wallet'
import { connectGuest, guestNow, settleGuest } from '../os/fanbase/guest'

describe('wallet proof', () => {
  it('writes addresses with the EIP 55 checksum', () => {
    // The examples from the EIP itself.
    for (const a of ['0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359', '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB'])
      expect(checksum(a.toLowerCase())).toBe(a)
  })
  it('lays the message out as the standard asks', () => {
    const lines = siweMessage({ domain: 'xborg.com', address: '0xabc', uri: 'https://xborg.com', chainId: 42161, nonce: 'n0nce123', issuedAt: '2026-12-25T00:00:00.000Z' }).split('\n')
    expect(lines[0]).toBe('xborg.com wants you to sign in with your Ethereum account:')
    expect(lines.slice(1, 6)).toEqual(['0xabc', '', 'Prove this wallet is yours on XBorg. Nothing is sent or spent.', '', 'URI: https://xborg.com'])
    expect(lines.slice(6)).toEqual(['Version: 1', 'Chain ID: 42161', 'Nonce: n0nce123', 'Issued At: 2026-12-25T00:00:00.000Z'])
  })
})

describe('a wallet connected before signing in', () => {
  const mine = '0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed'
  const other = '0xfb6916095ca1df60bb79ce92ce3ea74c37c5d359'
  const wallet = (accounts: string[]) => ({ id: 'injected', name: 'W', icon: null, eth: { request: async () => accounts } })
  it('waits, and is never swapped for another address when it is linked', async () => {
    // Seven XBG in the wallet and five staked, in one open and one closed position.
    const hex = (...xs: bigint[]) => '0x' + xs.map((x) => x.toString(16).padStart(64, '0')).join('')
    const xbg = 10n ** 18n
    vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
      const calls = JSON.parse(init.body) as { id: number; params: [{ data: string }] }[]
      const say = (d: string) =>
        d.startsWith('0x70a08231') ? hex(7n * xbg) : d.startsWith('0xeddf7570') ? hex(32n, 2n, 1n, 2n) : d.endsWith('1') ? hex(1n, 5n * xbg, 2n, 1772668800n, 1804204800n, 1n) : hex(1n, 90n * xbg, 0n, 1700000000n, 1707776000n, 0n)
      return new Response(JSON.stringify(calls.map((c) => ({ id: c.id, result: say(c.params[0].data) })).reverse()))
    })
    expect(await readXbg(mine)).toEqual({ total: 12, staked: 5, since: '2026-03-05', months: 12 })
    await connectGuest(wallet([mine]))
    await vi.waitFor(() => expect(guestNow()).toMatchObject({ address: mine, xbg: 12 }))
    vi.stubGlobal('ethereum', wallet([other]).eth)
    await expect(proveWallet([])).rejects.toThrow('Your wallet is on another account')
    settleGuest([other])
    expect(guestNow()).not.toBeNull()
    settleGuest([checksum(mine)])
    expect(guestNow()).toBeNull()
    vi.unstubAllGlobals()
  })
})

describe('account', () => {
  it('drops the tail of a handle', () => expect(shortHandle('Wolf86#7909')).toBe('Wolf86'))
  it('ignores a sign in token this tab did not ask for, and takes it out of the address', () => {
    window.history.replaceState(null, '', '/?token=someone-else')
    expect(takeCallback()).toBeNull()
    expect(window.location.search).toBe('')
  })
  it('reads a community quest', () => {
    const q = toQuest({ questId: 'q', title: 'Spread the Word', completionCount: 75, completedAt: null, template: { name: 'twitter.like' }, tags: [{ label: 'Hunt season' }], rewards: [{ rewardHandlerArgs: { amount: 5, name: 'Shards' } }] })
    expect(q).toMatchObject({ title: 'Spread the Word', group: 'Hunt season', reward: '+5 Shards', done: false, count: 75 })
  })
})

describe('new quests', () => {
  const q = (id: string, done = false) => ({ id, title: id, kind: '', group: '', reward: '', done, count: 0 })
  it('stays quiet on a first visit', () => expect(newQuests([q('a')], null)).toEqual([]))
  it('finds only what is new and not done', () => expect(newQuests([q('a'), q('b'), q('c', true)], new Set(['a'])).map((x) => x.id)).toEqual(['b']))
})

describe('questing', () => {
  it('records nothing until someone is signed in', () => {
    openQuesting(false)
    const before = window.localStorage.getItem('xborg-os-quests')
    track('open:card')
    visit()
    expect(window.localStorage.getItem('xborg-os-quests')).toBe(before)
  })
})

describe('the saved card', () => {
  const row = { handle: 'sam', finish: 'gold' as const, background: 'plume' as const, effect: 'crt' as const, memberNo: 12, madeOn: '2026-12-25' }
  it('comes back on a new browser with its number', () => {
    attachAccount('u-new', 'sam', null, row)
    const s = holderNow()
    expect(s).toMatchObject({ owner: 'u-new', equipped: 'gold', card: { handle: 'sam', background: 'plume', effect: 'crt', memberNo: 12 } })
    expect(s.card!.saved).toBe(cardFingerprint(s))
  })
  it('keeps a change that was not saved yet', () => {
    // Locked: nothing changes. Earned: it is worn.
    chooseBackground('warp')
    expect(holderNow().card!.background).toBe('plume')
    reportActivity({ streak: 0, chomp: 1500, secrets: 0, calls: 0, level: 1, clicks: 0 }, [])
    chooseBackground('warp')
    attachAccount('u-new', 'sam', null, row)
    expect(holderNow().card!.background).toBe('warp')
  })
  it('made before signing in comes along, but never over a card they already have', () => {
    detachAccount()
    forgeCard({ handle: 'early', provider: 'google', holder: false, background: 'mist' })
    attachAccount('u-first', 'x', null, null)
    expect(holderNow()).toMatchObject({ owner: 'u-first', card: { handle: 'early' } })
    detachAccount()
    expect(holderNow().card).toBeNull()
    forgeCard({ handle: 'other', provider: 'google', holder: false, background: 'mist' })
    attachAccount('u-second', 'x', null, row)
    expect(holderNow().card!.handle).toBe('sam')
  })
  it('refuses a look that is not ours', () => {
    const look = { handle: 'sam', finish: 'gold', background: 'plume', effect: 'crt' }
    expect(readLook({ ...look, user_id: 'someone' })).toEqual(look)
    for (const bad of [null, {}, { ...look, finish: 'diamond' }, { ...look, handle: '<b>' }, { ...look, handle: 'x'.repeat(19) }]) expect(readLook(bad)).toBeNull()
  })
})

describe('asking again', () => {
  it('tries a dropped request again, but takes a refusal as the answer', async () => {
    let n = 0
    expect(await patiently(async () => { if (++n < 3) throw new TypeError('dropped'); return 'ok' }, [0, 0, 0])).toBe('ok')
    n = 0
    await expect(patiently(async () => { n++; throw new ApiError(403, null) }, [0, 0, 0])).rejects.toThrow('403')
    expect(n).toBe(1)
    n = 0
    await expect(patiently(async () => { n++; throw new ApiError(503, null) }, [0, 0])).rejects.toThrow('503')
    expect(n).toBe(3)
  })
})
