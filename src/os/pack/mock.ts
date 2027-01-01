import { useSyncExternalStore } from 'react'
import type { Mode } from './scene'

type Contents = 'boosts' | 'real'

// MOCK, not built. Which version of the pack opening is on show. Set by
// ?pack=tear, heat or quiet, and ?has=real or boosts, on the dev server only.

export const MODES: { id: Mode; name: string }[] = [
  { id: 'tear', name: 'Tear' },
  { id: 'heat', name: 'Heat' },
  { id: 'quiet', name: 'Quiet' },
]

type Mock = { mode: Mode; contents: Contents; open: boolean; n: number }

function fromUrl(): Mock | null {
  if (!import.meta.env.DEV || typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  const want = q.get('pack')
  if (!want) return null
  return { mode: MODES.find((m) => m.id === want)?.id ?? 'tear', contents: q.get('has') === 'boosts' ? 'boosts' : 'real', open: true, n: 0 }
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
