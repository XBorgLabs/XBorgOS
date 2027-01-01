import { useEffect, useRef, useState } from 'react'
import { useFound, walletsHere, type Found } from './guest'

const Glyph = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 7V5a1.5 1.5 0 0 0-1.5-1.5H5.5a2.25 2.25 0 0 0 0 4.5H19a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H5.5a2.25 2.25 0 0 1-2.25-2.25V5.75" />
    <circle cx="16.5" cy="14.25" r="1.1" fill="currentColor" stroke="none" />
  </svg>
)

// The wallet's own icon, or a plain wallet when it sends none or a broken one,
// so the names always line up.
function Mark({ icon }: { icon: string | null }) {
  const [broken, setBroken] = useState(false)
  return <span className="os-wallet-mark">{icon && !broken ? <img src={icon} alt="" onError={() => setBroken(true)} /> : <Glyph size={14} />}</span>
}

// One button for a wallet, wherever one is asked for. With a single wallet
// installed it goes straight there; with several it opens into a short list.
export default function WalletButton({
  label,
  busy,
  disabled,
  className,
  start,
  onPick,
  onNone,
}: {
  label: string
  busy: boolean
  disabled?: boolean
  className?: string
  // Pressed already, somewhere else that led here.
  start?: boolean
  onPick: (w: Found) => void
  onNone: (message: string) => void
}) {
  useFound()
  const [choosing, setChoosing] = useState(false)
  function press() {
    const all = walletsHere()
    if (all.length > 1) setChoosing(true)
    else if (all.length) onPick(all[0])
    else
      onNone(
        window.matchMedia?.('(pointer: coarse)').matches
          ? 'Open this page in your wallet app to connect it, or sign in now and link it later.'
          : 'No wallet found in this browser. Sign in now and link one later.',
      )
  }
  const started = useRef(false)
  useEffect(() => {
    if (!start || started.current) return
    started.current = true
    press()
  }, [start])
  if (choosing && !busy)
    return (
      <>
        {walletsHere().map((w) => (
          <button
            key={w.id}
            type="button"
            className={`os-wallet-pick is-choice${className ? ` ${className}` : ''}`}
            disabled={disabled}
            onClick={() => {
              setChoosing(false)
              onPick(w)
            }}
          >
            <Mark icon={w.icon} />
            <span>{w.name}</span>
          </button>
        ))}
      </>
    )
  return (
    <button
      type="button"
      className={`os-wallet-pick${className ? ` ${className}` : ''}`}
      disabled={disabled || busy}
      onClick={press}
    >
      {className === 'is-wide' ? (
        <Glyph size={17} />
      ) : null}
      {busy ? 'Check your wallet' : label}
    </button>
  )
}
