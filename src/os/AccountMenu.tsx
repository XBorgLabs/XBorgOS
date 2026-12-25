import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { refreshAccount, shortAddress, signOut, unlinkWallet, useAccount } from './fanbase/account'
import { hasSession } from './fanbase/client'
import { forgetGuest, useGuest, type Found } from './fanbase/guest'
import SignIn from './fanbase/SignIn'
import WalletButton from './fanbase/WalletButton'
import { useMyName, fmt } from './vault/holder'

// The account, in the menu bar: sign in, who you are, the wallet linked to
// you, sign out. A linked wallet connects itself on sign in. Same dropdown as
// the XBorg menu.

// `quiet` while the card forge is up: it links the wallet itself.
export default function AccountMenu({ onVault, quiet }: { onVault: () => void; quiet: boolean }) {
  const reduce = useReducedMotion()
  const { status, returning, me, error } = useAccount()
  const myName = useMyName(me?.handle ?? '')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState('')
  // Unlinking asks once more, on the same row.
  const [sure, setSure] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  // A wallet connected before signing in: once back, the menu opens by itself
  // for the one signature that is left. Asked once.
  const guest = useGuest()
  const offered = useRef('')
  useEffect(() => {
    if (!me || !guest || quiet || offered.current === guest.address) return
    const t = window.setTimeout(() => {
      offered.current = guest.address
      setOpen(true)
    }, 700)
    return () => window.clearTimeout(t)
  }, [me, guest, quiet])

  useEffect(() => {
    if (!open) return
    setSure(null)
    setSaid('')
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      root.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  async function act(fn: () => Promise<unknown>, failed: (e: unknown) => string | Promise<string>) {
    setBusy(true)
    setSaid('')
    try {
      await fn()
    } catch (e) {
      setSaid(await failed(e))
    }
    setBusy(false)
  }
  const link = (picked?: Found) =>
    act(
      async () => {
        const w = await import('./fanbase/wallet')
        await w.proveWallet((me?.wallets ?? []).map((x) => x.address), picked?.eth)
        await refreshAccount()
      },
      async (e) => (await import('./fanbase/wallet')).walletError(e),
    )

  const name = status === 'loading' ? (returning ? 'Account' : 'Signing in') : me ? myName : 'Sign in'
  const note = said || error

  return (
    <div className="os-menubar-menu os-account" ref={root}>
      <button type="button" className={`os-account-btn${open ? ' is-open' : ''}`} aria-label={me ? `Account, ${myName}` : name} aria-haspopup={me ? 'menu' : 'dialog'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="7" r="5" />
          <path d="M2 22a10 8.5 0 0 1 20 0Z" />
        </svg>
        <span className="os-account-name">{name}</span>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            className={`os-menubar-dropdown${me || hasSession() ? '' : ' is-signin'}`}
            role={me ? 'menu' : 'dialog'}
            aria-label="Account"
            initial={reduce ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            transition={{ duration: 0.14 }}
          >
            {me ? (
              <>
                <p className="os-account-line">
                  <span>{myName}</span>
                  <span>Level {me.level}</span>
                </p>
                <span className="os-menubar-sep" role="separator" />
                {me.wallets.map((w) => (
                  <button
                    key={w.walletId}
                    type="button"
                    role="menuitem"
                    className="os-account-row"
                    disabled={busy}
                    onClick={() => (sure === w.walletId ? act(() => unlinkWallet(w.walletId), () => 'That wallet could not be unlinked. Try again.') : setSure(w.walletId))}
                  >
                    <span>{shortAddress(w.address)}</span>
                    <span>{sure === w.walletId ? 'Click to unlink' : 'Connected'}</span>
                  </button>
                ))}
                {me.held && me.held.xbg !== null ? (
                  <p className="os-account-line">
                    <span>{me.held.stake ? 'XBG, staked included' : 'XBG'}</span>
                    <span>{fmt(me.held.xbg)}</span>
                  </p>
                ) : null}
                {guest ? (
                  <div className="os-account-guest">
                    <p>
                      <span>{shortAddress(guest.address)}</span>
                      <span>{typeof guest.xbg === 'number' ? `${fmt(guest.xbg)} XBG` : 'Not linked yet'}</span>
                    </p>
                    <p className="os-account-guest-say">One signature links it to you. Nothing is sent or spent.</p>
                    <button type="button" className="os-account-sign" disabled={busy} onClick={() => link()}>
                      {busy ? 'Check your wallet' : 'Sign to link it'}
                    </button>
                    <button type="button" className="os-account-later" disabled={busy} onClick={forgetGuest}>
                      Not now
                    </button>
                  </div>
                ) : (
                  <WalletButton label={me.wallets.length ? 'Link another wallet' : 'Link a wallet'} busy={busy} onPick={link} onNone={setSaid} />
                )}
                <span className="os-menubar-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    onVault()
                  }}
                >
                  Your Vault
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false)
                    signOut()
                  }}
                >
                  Sign out
                </button>
              </>
            ) : hasSession() && status !== 'loading' ? (
              <>
                <button type="button" role="menuitem" onClick={() => void refreshAccount()}>
                  Try again
                </button>
                <button type="button" role="menuitem" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <p className="os-account-title">Your XBorg account</p>
                <p className="os-account-sub">One place for your card, XBG and quests</p>
                <SignIn to="desktop" />
              </>
            )}
            {/* The sign in panel says its own. */}
            {note && (me || hasSession()) ? (
              <p className="os-account-note" role="status">
                {note}
              </p>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
