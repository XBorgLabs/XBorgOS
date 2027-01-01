import { useState } from 'react'
import { PROVIDERS, fmt } from '../vault/holder'
import { missing, retry, shortAddress, useAccount } from './account'
import { beginLogin, lastProvider, type LoginProvider, type ReturnTo } from './client'
import { connectGuest, forgetGuest, useGuest, type Found } from './guest'
import ProviderMark from './ProviderMark'
import WalletButton from './WalletButton'

const OTHERS = PROVIDERS.filter((p) => p.id !== 'google').map((p) => ({ id: (p.id === 'x' ? 'twitter' : p.id) as LoginProvider, name: p.name }))

// The one way in, the same everywhere someone needs to be signed in. Start
// with an account or start with a wallet: a wallet shows its XBG at once, then
// is saved to the account that signs in next.
export default function SignIn({ to }: { to: ReturnTo }) {
  const { status, error } = useAccount()
  const guest = useGuest()
  const [leaving, setLeaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const [trouble, setTrouble] = useState('')
  // Said when it was not Google: another one would be another account.
  const [last] = useState(() => OTHERS.find((p) => p.id === lastProvider()))
  async function go(p: LoginProvider) {
    setLeaving(true)
    setTrouble('')
    try {
      await beginLogin(p, to)
    } catch {
      setLeaving(false)
      setTrouble('FanBase did not answer. Try again in a moment.')
    }
  }
  async function connect(w: Found) {
    setAsking(true)
    setTrouble('')
    try {
      await connectGuest(w)
    } catch (e) {
      setTrouble((await import('./wallet')).walletError(e))
    }
    setAsking(false)
  }
  const note = trouble || error || (last ? `You used ${last.name} last time.` : '')
  const off = leaving || status === 'loading'
  return (
    <div className="os-signin-box">
      {guest ? (
        <>
          <div className="os-signin-wallet">
            <span className="os-signin-wallet-text">
              <span>{shortAddress(guest.address)}</span>
              <span role="status">{guest.xbg === undefined ? 'Reading your XBG' : guest.xbg === null ? 'Balance could not be read' : `${fmt(guest.xbg)} XBG`}</span>
            </span>
            <button type="button" className="os-signin-drop" aria-label="Remove this wallet" onClick={forgetGuest}>
              <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <p className="os-signin-save">Now save it to your account</p>
        </>
      ) : null}
      <div className="os-signin">
        <button type="button" className="os-signin-main" disabled={off} onClick={() => go('google')}>
          <ProviderMark id="google" />
          {leaving ? 'Opening' : 'Continue with Google'}
        </button>
        {guest ? null : <WalletButton label="Connect wallet" busy={asking} disabled={off} className="is-wide" onPick={connect} onNone={setTrouble} />}
        {OTHERS.map((p) => (
          <button key={p.id} type="button" className="os-signin-icon" aria-label={`Continue with ${p.name}`} title={p.name} disabled={off} onClick={() => go(p.id)}>
            <ProviderMark id={p.id} />
          </button>
        ))}
      </div>
      {note ? (
        <p className="os-signin-note" role="status">
          {note}
        </p>
      ) : null}
      {error && !trouble && missing() ? (
        <button type="button" className="vv-ghost" onClick={retry}>
          Try again
        </button>
      ) : null}
    </div>
  )
}
