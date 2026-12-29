import { XBG_CONTRACTS } from '../data'

// The XBG a wallet holds on Arbitrum: in the wallet, and locked in XBorg's
// staking contract, read straight from the chain. Ethereum and Solana are not
// counted, nor the SwissBorg vaults, which can't be tied to a person.

const RPC = 'https://arb1.arbitrum.io/rpc'
const STAKING = '0x9f14a3e71a32eeb18b5172a2b37d7c1a53d09013'
const word = (x: string) => x.replace(/^0x/, '').toLowerCase().padStart(64, '0')
const words = (hex: string) => (hex.slice(2).match(/.{64}/g) ?? []).map((w) => BigInt(`0x${w}`))
const whole = (wei: bigint) => Number(wei / 10n ** 18n)
const date = (seconds: bigint) => new Date(Number(seconds) * 1000).toISOString().slice(0, 10)

// Several reads in one request, answered in order. Any failure throws, so a
// total is never shown short.
async function read(calls: { to: string; data: string }[], again = true): Promise<string[]> {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(calls.map((c, id) => ({ jsonrpc: '2.0', id, method: 'eth_call', params: [c, 'latest'] }))),
    signal: AbortSignal.timeout(10000),
  })
  const out = (await res.json().catch(() => null)) as { id: number; result?: string }[] | null
  const results = calls.map((_, id) => (Array.isArray(out) ? out.find((r) => r.id === id)?.result : undefined))
  if (results.every((r) => r && r !== '0x')) return results as string[]
  // The public endpoint turns people away when it is busy: once more, later.
  if (!again) throw new Error('No balance')
  await new Promise((r) => setTimeout(r, 900))
  return read(calls, false)
}

// `since` is the start of the oldest stake still locked, `months` the longest.
export type Xbg = { total: number; staked: number; since: string | null; months: number }

export async function readXbg(address: string): Promise<Xbg> {
  const [wallet, ids] = await read([
    { to: XBG_CONTRACTS[0].address, data: `0x70a08231${word(address)}` },
    { to: STAKING, data: `0xeddf7570${word(address)}` },
  ])
  // A list comes back as its offset, its length, then its items.
  const mine = words(ids).slice(2)
  const rows = mine.length ? await read(mine.map((id) => ({ to: STAKING, data: `0x99fbab88${word(id.toString(16))}` }))) : []
  // owner, amount, tier, start, unlock, active
  const open = rows.map(words).filter((p) => p[5] === 1n)
  const wei = open.reduce((a, p) => a + p[1], 0n)
  return {
    total: whole(BigInt(wallet) + wei),
    staked: whole(wei),
    since: open.length ? date(open.reduce((a, p) => (p[3] < a ? p[3] : a), open[0][3])) : null,
    months: open.reduce((a, p) => Math.max(a, Math.round(Number(p[4] - p[3]) / 86_400 / 30.4)), 0),
  }
}

// Each stake still open, soonest to end first.
export type Position = { id: string; amount: number; since: number; until: number }
export async function readPositions(address: string): Promise<Position[]> {
  const [ids] = await read([{ to: STAKING, data: `0xeddf7570${word(address)}` }])
  const mine = words(ids).slice(2).map(String)
  const rows = mine.length ? await read(mine.map((id) => ({ to: STAKING, data: `0x99fbab88${word(BigInt(id).toString(16))}` }))) : []
  return rows
    .map(words)
    .map((p, i) => ({ id: mine[i], amount: whole(p[1]), since: Number(p[3]), until: Number(p[4]), open: p[5] === 1n }))
    .filter((p) => p.open)
    .sort((a, b) => a.until - b.until)
}

// Several wallets as one holder.
export const addXbg = (all: Xbg[]): Xbg => ({
  total: all.reduce((a, x) => a + x.total, 0),
  staked: all.reduce((a, x) => a + x.staked, 0),
  since: all.reduce<string | null>((a, x) => (x.since && (!a || x.since < a) ? x.since : a), null),
  months: Math.max(0, ...all.map((x) => x.months)),
})
