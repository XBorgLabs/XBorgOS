import { useSyncExternalStore } from 'react'

// What the staking wallet holds. Lit: a Prometheus. Plated: a Chestplate.
// Trying: someone without a Prometheus is trying its card on, so they see all
// of it until they put it back. Never saved, so it is always as the wallet is now.

let lit = false
let plated = false
let trying = false
const listeners = new Set<() => void>()
export function onLit(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}
const tell = () => listeners.forEach((l) => l())

export function setLit(next: boolean) {
  if (lit === next) return
  lit = next
  tell()
}
export function setPlated(next: boolean) {
  if (plated === next) return
  plated = next
  tell()
}
export function setTrying(next: boolean) {
  if (trying === next) return
  trying = next
  tell()
}
export const isLit = () => lit
export const isPlated = () => plated

// Holds one: for anything that says so.
export const useLit = () => useSyncExternalStore(onLit, isLit, () => false)
export const usePlated = () => useSyncExternalStore(onLit, isPlated, () => false)
// Holds one or is trying it: for how the desktop looks.
export const useFire = () => useSyncExternalStore(onLit, () => lit || trying, () => false)
