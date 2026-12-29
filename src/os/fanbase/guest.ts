import { useSyncExternalStore } from 'react'
import { readXbg } from './xbg'

// The wallets in this browser, and the one a visitor connected before signing
// in. Connecting only shares an address, so it shows someone their XBG but is
// not an account: it waits here, through the trip to Google or Discord and
// back, until one signature links it to whoever signed in.

export type Eth = { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> }
export type Found = { id: string; name: string; icon: string | null; eth: Eth }
// `xbg` is missing while it is being read, and null when it could not be.
export type Guest = { address: string; walletId: string; xbg?: number | null }

const KEY = 'xborg-os-guest-wallet'
const listeners = new Set<() => void>()
const tell = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

// ---------- Wallets in this browser ----------
// Each one announces itself (EIP 6963), so with two installed the visitor
// picks, rather than whichever took window.ethereum last.

let found: Found[] = []
type Announce = CustomEvent<{ info?: { uuid?: string; rdns?: string; name?: string; icon?: string }; provider?: Eth }>
if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', (e) => {
    const { info, provider } = (e as Announce).detail ?? {}
    const id = info?.rdns || info?.uuid
    if (!id || !provider || found.some((f) => f.id === id)) return
    // Some send their icon with stray space around it.
    const icon = info?.icon?.trim()
    found = [...found, { id, name: info?.name || 'Wallet', icon: icon && /^data:image\//i.test(icon) ? icon : null, eth: provider }]
    tell()
  })
  window.dispatchEvent(new Event('eip6963:requestProvider'))
}
export function walletsHere(): Found[] {
  if (found.length) return found
  const eth = (window as unknown as { ethereum?: Eth }).ethereum
  return eth ? [{ id: 'injected', name: 'Browser wallet', icon: null, eth }] : []
}
export const useFound = () => useSyncExternalStore(subscribe, () => found, () => found)

// ---------- Connected, not linked yet ----------

function load(): Guest | null {
  try {
    const g = JSON.parse(window.sessionStorage.getItem(KEY) ?? 'null') as Guest | null
    return g && /^0x[0-9a-f]{40}$/i.test(g.address) ? g : null
  } catch {
    return null
  }
}
let guest: Guest | null = typeof window === 'undefined' ? null : load()
function put(next: Guest | null) {
  guest = next
  try {
    if (next) window.sessionStorage.setItem(KEY, JSON.stringify(next))
    else window.sessionStorage.removeItem(KEY)
  } catch {
    // Not kept through a sign in: it can be connected again after.
  }
  tell()
}
export const useGuest = () => useSyncExternalStore(subscribe, () => guest, () => null)
export const guestNow = () => guest
export const forgetGuest = () => put(null)
// Already on the account: nothing left to do with it.
export function settleGuest(linked: string[]) {
  if (guest && linked.some((l) => l.toLowerCase() === guest!.address.toLowerCase())) put(null)
}

async function weigh(address: string) {
  const xbg = await readXbg(address).then((x) => x.total, () => null)
  if (guest?.address === address) put({ ...guest, xbg })
}
// Reloaded while it was still being read.
if (guest && guest.xbg === undefined) void weigh(guest.address)

export async function connectGuest(w: Found) {
  const [address] = (await w.eth.request({ method: 'eth_requestAccounts' })) as string[]
  if (!address) throw new Error('No account was shared.')
  put({ address, walletId: w.id })
  void weigh(address)
}
