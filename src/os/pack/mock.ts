import { useSyncExternalStore } from 'react'
import type { Mode } from './scene'

type Contents = 'boosts' | 'real'

// MOCK, not built. Which version of the pack opening is on show. Set by
// ?pack=tear, heat or quiet, and ?has=real or boosts, on the dev server only.

export const MODES: { id: Mode; name: string }[] = [
  { id: 'tear', name: 'Tear' },
  { id: 'heat', name: 'Heat' },
  { id: 'quiet', name: 'Quiet' },
  { id: 'chomp', name: 'Chomp' },
  { id: 'pull', name: 'Pull the X' },
  { id: 'burn', name: 'Prometheus' },
]

// `day` is how far the season has got: the pack file on the desktop fills with
// it. `kept` is the real card, out on the desktop.
type Mock = { mode: Mode; contents: Contents; open: boolean; n: number; day: number; kept: boolean }

function fromUrl(): Mock | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  const want = q.get('pack')
  if (!want) return null
  return { mode: MODES.find((m) => m.id === want)?.id ?? (want === 'file' ? 'chomp' : 'tear'), contents: q.get('has') === 'boosts' ? 'boosts' : 'real', open: want !== 'file', n: 0, day: want === 'file' ? 12 : 30, kept: false }
}

let mock = fromUrl()
const listeners = new Set<() => void>()

export function setMock(next: Partial<Mock>) {
  if (!mock) return
  mock = { ...mock, ...next, n: mock.n + 1 }
  listeners.forEach((l) => l())
}

export const useMock = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => mock,
  )
