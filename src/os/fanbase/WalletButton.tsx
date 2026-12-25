import { useState } from 'react'
import { useFound, walletsHere, type Found } from './guest'

// One button for a wallet, wherever one is asked for. With a single wallet
// installed it goes straight there; with several it opens into a short list.
export default function WalletButton({
  label,
  busy,
  disabled,
  className,
  onPick,
  onNone,
}: {
  label: string
  busy: boolean
  disabled?: boolean
  className?: string
  onPick: (w: Found) => void
  onNone: (message: string) => void
}) {
  useFound()
  const [choosing, setChoosing] = useState(false)
  if (choosing && !busy)
    return (
      <>
        {walletsHere().map((w) => (
          <button
            key={w.id}
            type="button"
            className={`os-wallet-pick${className ? ` ${className}` : ''}`}
            disabled={disabled}
            onClick={() => {
              setChoosing(false)
              onPick(w)
            }}
          >
            {w.icon ? <img src={w.icon} alt="" width={18} height={18} /> : null}
            {w.name}
          </button>
        ))}
      </>
    )
  return (
    <button
      type="button"
      className={`os-wallet-pick${className ? ` ${className}` : ''}`}
      disabled={disabled || busy}
      onClick={() => {
        const all = walletsHere()
        if (all.length > 1) setChoosing(true)
        else if (all.length) onPick(all[0])
        else
          onNone(
            window.matchMedia?.('(pointer: coarse)').matches
              ? 'Open this page in your wallet app to connect it, or sign in now and link it later.'
              : 'No wallet found in this browser. Sign in now and link one later.',
          )
      }}
    >
      {className === 'is-wide' ? (
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 7V5a1.5 1.5 0 0 0-1.5-1.5H5.5a2.25 2.25 0 0 0 0 4.5H19a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5.5a2.25 2.25 0 0 1-2.25-2.25V5.75" />
          <circle cx="16.5" cy="14.25" r="1.1" fill="currentColor" stroke="none" />
        </svg>
      ) : null}
      {busy ? 'Check your wallet' : label}
    </button>
  )
}
