import { useEffect, useSyncExternalStore } from 'react'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { guestNow, walletsHere, type Eth } from '../fanbase/guest'

// The live XBG season, and pledging to it. A pledge is one readable message
// signed in the visitor's wallet: no approval, no transaction, no gas.

export type Earn = {
  season: { number: number; pool: number; opens: number; closes: number; pledged: number; wallets: number | null }
  // The whole pool of pledges, in points: so far, added each day, days left.
  field: { points: number; daily: number; left: number }
  mine: { address: string; pledged: number; multiplier: number; eligible: boolean; estimate: number; boosts: Record<string, number> } | null
  // Whether a pledge can be sent from here, or finishes on xborg.com.
  pledging: boolean
}
type State = { data: Earn | null; failed: boolean; address: string | null }

let state: State = { data: null, failed: false, address: null }
let asked = 0
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const subscribeEarn = subscribe
export const earnNow = () => state

export async function loadEarn(address: string | null) {
  const mine = ++asked
  // Another wallet's figures never stay up while this one's load.
  if (address !== state.address) set({ address, data: state.data && { ...state.data, mine: null }, failed: false })
  try {
    const res = await fetch(`/api/earn${address ? `?address=${address.toLowerCase()}` : ''}`, { signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error('unavailable')
    const data = (await res.json()) as Earn
    if (mine === asked) set({ data, failed: false })
  } catch {
    if (mine === asked) set({ failed: true })
  }
}

export type Board = { season: number; rows: { rank: number; address: string; pledged: number; multiplier: number }[] }
export type Past = { number: number; pool: number; opens: number; closes: number; pledged: number; paid: boolean; mine: { pledged: number; earned: number } | null }
async function part<T>(query: string): Promise<T> {
  const res = await fetch(`/api/earn?${query}`, { signal: AbortSignal.timeout(40_000) })
  if (!res.ok) throw new Error('unavailable')
  return res.json() as Promise<T>
}
export const readBoard = () => part<Board>('part=board')
export const readPast = (address: string | null) => part<Past[]>(`part=past${address ? `&address=${address.toLowerCase()}` : ''}`)

// Kept fresh while something on screen is showing it, and on coming back from
// xborg.com, where a pledge may just have been made.
export function useEarn(address: string | null) {
  useEffect(() => {
    void loadEarn(address)
    const t = window.setInterval(() => document.visibilityState === 'visible' && void loadEarn(address), 120_000)
    const back = () => document.visibilityState === 'visible' && void loadEarn(address)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', back)
    }
  }, [address])
  return useSyncExternalStore(subscribe, () => state, () => state)
}

// What a pledge would bring. `rest` starts today, with the days already gone
// lost; `full` is a whole season at today's level of pledging.
export function worth({ season, field }: Earn, amount: number, multiplier: number) {
  const daily = amount * multiplier
  if (!(daily > 0) || !(field.daily > 0)) return { rest: 0, full: 0 }
  return {
    rest: ((daily * field.left) / (field.points + (field.daily + daily) * field.left)) * season.pool,
    full: (daily / (field.daily + daily)) * season.pool,
  }
}

// The earn service checks the signature against exactly these words. The same
// ones are in api/earn.js, and a test holds the two together.
export const pledgeMessage = (p: { address: string; amount: string; season: number; issuedAt: string }) =>
  `XBorg Pledge XBG\n\nWallet: ${p.address}\nAmount: ${p.amount} XBG\nSeason: ${p.season}\nIssued At: ${p.issuedAt}\nVersion: 1\n\nSigning is free and does not move your tokens. It confirms the amount you are committing to keep in your wallet.`

export class PledgeError extends Error {}

// The wallet in this browser that holds the address. Asking which accounts it
// already shares opens no popup.
async function holding(address: string): Promise<Eth> {
  const here = walletsHere()
  const guest = guestNow()
  const has = (all: unknown) => Array.isArray(all) && all.some((a) => String(a).toLowerCase() === address)
  for (const w of here) if (has(await w.eth.request({ method: 'eth_accounts' }).catch(() => null))) return w.eth
  const ask = here.find((w) => w.id === guest?.walletId) ?? (here.length === 1 ? here[0] : null)
  if (ask && has(await ask.eth.request({ method: 'eth_requestAccounts' }))) return ask.eth
  throw new PledgeError(`Open the wallet that holds ${address.slice(0, 6)}…${address.slice(-4)} and try again.`)
}

export type PledgeResult = { result: 'done' | 'closed' | 'short' | 'refused' | 'unsure' | 'off'; pledged?: number | null }

export async function sendPledge(owner: string, amount: string, season: number, onSigned: () => void): Promise<PledgeResult> {
  const address = owner.toLowerCase()
  const eth = await holding(address)
  const issuedAt = new Date().toISOString()
  const message = pledgeMessage({ address, amount, season, issuedAt })
  const signature = await eth.request({ method: 'personal_sign', params: [`0x${bytesToHex(utf8ToBytes(message))}`, address] })
  onSigned()
  try {
    const res = await fetch('/api/earn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address, amount, season, issuedAt, signature }) })
    const out = (await res.json()) as PledgeResult
    return out.result ? out : { result: 'unsure' }
  } catch {
    return { result: 'unsure' }
  }
}
