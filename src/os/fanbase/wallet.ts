import { keccak_256 } from '@noble/hashes/sha3.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { ApiError, api } from './client'
import { guestNow, walletsHere, type Eth } from './guest'

// Proves an Ethereum wallet to FanBase: a one time code from the API, a
// standard "Sign-In with Ethereum" message signed in the visitor's own wallet,
// then /attach links it to their account. Nothing is sent or spent.

// FanBase refuses an address without its mixed case checksum (EIP 55).
export function checksum(address: string) {
  const a = address.toLowerCase().replace(/^0x/, '')
  const hash = bytesToHex(keccak_256(utf8ToBytes(a)))
  return `0x${[...a].map((c, i) => (parseInt(hash[i], 16) >= 8 ? c.toUpperCase() : c)).join('')}`
}

export function siweMessage(m: { domain: string; address: string; uri: string; chainId: number; nonce: string; issuedAt: string }) {
  return `${m.domain} wants you to sign in with your Ethereum account:
${m.address}

Prove this wallet is yours on XBorg. Nothing is sent or spent.

URI: ${m.uri}
Version: 1
Chain ID: ${m.chainId}
Nonce: ${m.nonce}
Issued At: ${m.issuedAt}`
}

const toHex = (s: string) => `0x${bytesToHex(utf8ToBytes(s))}`

// Links the wallet connected before signing in, or the one picked now.
export async function proveWallet(linked: string[], picked?: Eth): Promise<string> {
  const guest = picked ? null : guestNow()
  const here = walletsHere()
  const eth = picked ?? (guest ? here.find((w) => w.id === guest.walletId) : here[0])?.eth ?? here[0]?.eth
  if (!eth) throw new Error('No wallet found in this browser.')
  const shared = (await eth.request({ method: 'eth_requestAccounts' })) as string[]
  // Only ever the address they were shown, never another one in that wallet.
  const raw = guest ? shared.find((a) => a.toLowerCase() === guest.address.toLowerCase()) : shared[0]
  if (!raw) throw new Error(guest ? `Your wallet is on another account. Switch it to ${guest.address.slice(0, 6)}…${guest.address.slice(-4)} and try again.` : 'No account was shared.')
  const address = checksum(raw)
  if (linked.some((l) => l.toLowerCase() === address.toLowerCase())) return address
  // FanBase checks signatures on Ethereum and Arbitrum.
  const chain = parseInt(String(await eth.request({ method: 'eth_chainId' })), 16)
  const got = await api<string | { nonce: string }>('/v1/user/wallet/nonce')
  const message = siweMessage({
    domain: window.location.host,
    address,
    uri: window.location.origin,
    chainId: chain === 1 ? 1 : 42161,
    nonce: typeof got === 'string' ? got : got.nonce,
    issuedAt: new Date().toISOString(),
  })
  const signature = await eth.request({ method: 'personal_sign', params: [toHex(message), raw] })
  await api('/v1/user/wallet/attach', { method: 'POST', body: { message, signature } })
  return address
}

export function walletError(e: unknown): string {
  const code = (e as { code?: number })?.code
  if (code === 4001) return 'You closed the request. Nothing was signed.'
  if (e instanceof ApiError) {
    const said = JSON.stringify(e.data ?? '')
    if (/already.?bound/i.test(said)) return 'This wallet is already linked to another account. Sign out, then sign in with the one you used before.'
    if (e.status === 401) return 'Your sign in ran out. Sign in again.'
    return 'FanBase could not check that signature. Try again.'
  }
  return e instanceof Error && !code ? e.message : 'The wallet did not answer. Try again.'
}
