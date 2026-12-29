import { useEffect, useRef, useState } from 'react'
import { refreshAccount, useAccount } from './account'
import { useGuest, type Found } from './guest'

// Links a wallet to whoever is signed in, right where they are: the wallet
// asks for one signature and nothing else opens.
export function useLinkWallet() {
  const { me } = useAccount()
  const guest = useGuest()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  async function link(picked?: Found) {
    if (!me || busy) return
    setBusy(true)
    setSaid(null)
    // Loaded here, so the signing code only arrives when it is needed.
    const w = await import('./wallet')
    try {
      await w.proveWallet(me.wallets.map((x) => x.address), picked?.eth)
      await refreshAccount()
    } catch (e) {
      if (alive.current) setSaid(w.walletError(e))
    }
    if (alive.current) setBusy(false)
  }
  return { busy, said, setSaid, link, guest }
}
