import type { ReactNode } from 'react'

export default function Shell({ at, name, said, onOpen, children }: { at: 'pack' | 'card'; name: string; said: string; onOpen: () => void; children: ReactNode }) {
  return (
    <button type="button" className="pk-icon" data-at={at} onClick={onOpen}>
      {children}
      <span className="pk-icon-name">{name}</span>
      <span className="pk-icon-said" aria-live="polite">{said}</span>
    </button>
  )
}
